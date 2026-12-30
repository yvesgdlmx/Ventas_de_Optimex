import validator from 'validator';
import smtp from '../config/correo.js';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import Usuario from '../models/Usuario.js';

const cookie = 'satx_facturacion';
const duracion = 8 * 60 * 60 * 1000;
const opciones = () => {
    const frontend = new URL(process.env.FRONTEND_URL);
    // Los subdominios públicos de Railway se consideran sitios independientes.
    const railway = frontend.protocol === 'https:' && frontend.hostname.endsWith('.up.railway.app');
    return {
        httpOnly: true, path: '/api',
        secure: process.env.NODE_ENV === 'production' || frontend.protocol === 'https:',
        sameSite: railway ? 'none' : 'strict',
        partitioned: railway
    };
};
const huella = valor => createHash('sha256').update(valor).digest('hex');
const nuevaSesion = () => {
    const token = randomBytes(32).toString('hex');
    return { token, sesion: huella(token), vence: Date.now() + duracion };
};
const publicar = ({ id, nombre, correo, rol, activo }) =>
    ({ id, nombre, correo, rol, activo });
const validarClave = clave => typeof clave === 'string' && clave.trim().length >= 12 &&
    Buffer.byteLength(clave) <= 72 && !clave.includes('\0');
const requisito = 'Usa al menos 12 caracteres y un máximo de 72 bytes.';
const normalizar = valor => typeof valor === 'string' ? valor.trim().toLowerCase() : '';

// Limitar los intentos por origen sin guardar contraseñas ni bloquear la cuenta de otro usuario.
const correoValido = correo => correo.length <= 254 && validator.isEmail(correo, { allow_utf8_local_part: false });
const sinRecuperacion = { recuperacion: null, recuperacion_vence: null };
const intentos = new Map();
let verificacionSMTP;
let verificarDesde = 0;
const limpiar = setInterval(() => {
    for (const [ip, datos] of intentos) if (datos.hasta <= Date.now()) intentos.delete(ip);
}, 60000);
limpiar.unref();
const claveInexistente = bcrypt.hash(randomBytes(32).toString('hex'), 12);

const iniciarSesion = async (req, res) => {
    try {
        const ahora = Date.now();
        let limite = intentos.get(req.ip);
        if (!limite || limite.hasta <= ahora) {
            limite = { cantidad: 0, hasta: ahora + 10 * 60000 };
            intentos.set(req.ip, limite);
        }
        if (++limite.cantidad > 10) {
            res.set('Retry-After', String(Math.ceil((limite.hasta - ahora) / 1000)));
            return res.status(429).json({ message: 'Demasiados intentos. Intenta de nuevo en unos minutos.' });
        }
        const correo = normalizar(req.body?.correo);
        const clave = req.body?.password;
        const mensaje = 'Correo o contraseña incorrectos.';
        if (!correoValido(correo) || typeof clave !== 'string' || Buffer.byteLength(clave) > 72) {
            return res.status(401).json({ message: mensaje });
        }
        // Las claves provisionales antiguas no deben convertirse en accesos permanentes.
        const cuenta = await Usuario.unscoped().findOne({ where: { correo, activo: true, temporal: false }, logging: false });
        const coincide = await bcrypt.compare(clave, cuenta?.password ?? await claveInexistente);
        if (!cuenta || cuenta.correo !== correo || !coincide) {
            return res.status(401).json({ message: mensaje });
        }
        const { token, sesion, vence } = nuevaSesion();
        const [cambios] = await Usuario.update({ sesion, vence }, {
            where: { id: cuenta.id, activo: true, password: cuenta.password }, logging: false
        });
        if (!cambios) {
            return res.status(401).json({ message: mensaje });
        }
        intentos.delete(req.ip);
        res.cookie(cookie, token, { ...opciones(), maxAge: duracion }).json({ ...publicar(cuenta), vence });
    } catch (error) {
        console.error('Error al iniciar sesión', error.name);
        res.status(500).json({ message: 'Error al iniciar sesión.' });
    }
}

const solicitarRecuperacion = async (req, res) => {
    try {
        const correo = normalizar(req.body?.correo);
        if (!correoValido(correo)) {
            return res.status(400).json({ message: 'Ingresa un correo válido.' });
        }
        const origen = new URL(process.env.FRONTEND_URL);
        if (!smtp ||
            (origen.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origen.hostname))) {
            return res.status(503).json({ message: 'La recuperación por correo aún no está disponible. Contacta al administrador.' });
        }
        const clave = 'recuperar:' + req.ip;
        const ahora = Date.now();
        let limite = intentos.get(clave);
        if (!limite || limite.hasta <= ahora) {
            limite = { cantidad: 0, hasta: ahora + 15 * 60000 };
            intentos.set(clave, limite);
        }
        if (++limite.cantidad > 10) {
            return res.status(429).json({ message: 'Espera unos minutos antes de volver a intentarlo.' });
        }
        // Verificar el buzón antes de consultar al usuario mantiene la respuesta independiente de la cuenta.
        if (ahora >= verificarDesde) {
            verificacionSMTP = smtp.verify();
            verificarDesde = ahora + 60000;
        }
        try {
            await verificacionSMTP;
        } catch (error) {
            console.error('No se pudo verificar el buzón de recuperación', error.code);
            return res.status(503).json({ message: 'No se pudo conectar al servicio de correo. Intenta de nuevo en un minuto.' });
        }
        res.status(202).json({ message: 'Si la cuenta está activa, recibirás un enlace válido por 20 minutos. Revisa también el correo no deseado.' });
        const cuenta = await Usuario.findOne({ attributes: ['id', 'correo'], where: { correo, activo: true }, logging: false });
        if (!cuenta || cuenta.correo !== correo) return;
        const token = randomBytes(32).toString('hex');
        const recuperacion = huella(token);
        const [cambios] = await Usuario.update({ recuperacion, recuperacion_vence: ahora + 20 * 60000 }, {
            where: { id: cuenta.id, correo, activo: true, [Op.or]: [
                { recuperacion_vence: null }, { recuperacion_vence: { [Op.lte]: ahora + 19 * 60000 } }
            ] }, logging: false
        });
        if (!cambios) return;
        try {
            await smtp.sendMail({
                to: { address: cuenta.correo },
                subject: 'Restablece tu contraseña de Facturación INK',
                text: 'Abre este enlace para elegir una contraseña nueva. Vence en 20 minutos y solo funciona una vez.\n\n' +
                    origen.origin + '/login#restablecer=' + token +
                    '\n\nSi no lo solicitaste, ignora este mensaje. Tu contraseña sigue igual.'
            });
        } catch (error) {
            await Usuario.update(sinRecuperacion, { where: { recuperacion }, logging: false });
            console.error('Error al enviar el correo de recuperación', error.code);
        }
    } catch (error) {
        console.error('Error al solicitar recuperación', error.name);
        if (!res.headersSent) res.status(500).json({ message: 'No se pudo iniciar la recuperación.' });
    }
}

const restablecerClave = async (req, res) => {
    try {
        const { token, password } = req.body ?? {};
        const mensaje = 'El enlace venció o ya fue utilizado. Solicita otro.';
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
            return res.status(400).json({ message: mensaje });
        }
        if (!validarClave(password)) return res.status(400).json({ message: requisito });
        const recuperacion = huella(token);
        const cuenta = await Usuario.unscoped().findOne({
            attributes: ['id', 'password'],
            where: { recuperacion, activo: true, recuperacion_vence: { [Op.gt]: Date.now() } }, logging: false
        });
        if (!cuenta) return res.status(400).json({ message: mensaje });
        if (await bcrypt.compare(password, cuenta.password)) {
            return res.status(400).json({ message: 'Elige una contraseña diferente.' });
        }
        const hash = await bcrypt.hash(password, 12);
        const [cambios] = await Usuario.update({
            password: hash, temporal: false, sesion: null, vence: null, ...sinRecuperacion
        }, {
            where: { id: cuenta.id, activo: true, recuperacion, recuperacion_vence: { [Op.gt]: Date.now() } },
            logging: false
        });
        if (!cambios) return res.status(400).json({ message: mensaje });
        res.clearCookie(cookie, opciones()).sendStatus(204);
    } catch (error) {
        console.error('Error al restablecer la contraseña', error.name);
        res.status(500).json({ message: 'No se pudo restablecer la contraseña.' });
    }
}

const verificarSesion = async (req, res, next) => {
    try {
        const token = req.headers.cookie?.split(';').map(c => c.trim())
            .find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1);
        const mensaje = 'Inicia sesión para continuar.';
        if (!token || !/^[a-f0-9]{64}$/.test(token)) {
            return res.status(401).json({ message: mensaje });
        }
        req.sesion = huella(token);
        req.cuenta = await Usuario.findOne({
            attributes: { include: ['vence'] },
            where: { sesion: req.sesion, activo: true, temporal: false, vence: { [Op.gt]: Date.now() } }, logging: false
        });
        if (!req.cuenta) {
            return res.status(401).json({ message: mensaje });
        }
        next();
    } catch (error) {
        console.error('Error al verificar la sesión', error.name);
        res.status(500).json({ message: 'Error al verificar la sesión.' });
    }
}

const soloAdmin = (req, res, next) => {
    if (req.cuenta.rol !== 'admin') {
        return res.status(403).json({ message: 'Acceso restringido.' });
    }
    next();
}

const perfil = (req, res) => {
    res.json({ ...publicar(req.cuenta), vence: Number(req.cuenta.vence) });
}

const cerrarSesion = async (req, res) => {
    try {
        await Usuario.update({ sesion: null, vence: null }, { where: { sesion: req.sesion }, logging: false });
        res.clearCookie(cookie, opciones()).sendStatus(204);
    } catch (error) {
        console.error('Error al cerrar la sesión', error.name);
        res.status(500).json({ message: 'Error al cerrar la sesión.' });
    }
}

const cambiarClave = async (req, res) => {
    try {
        const { actual, password } = req.body ?? {};
        if (!validarClave(password)) {
            return res.status(400).json({ message: requisito });
        }
        const cuenta = await Usuario.unscoped().findByPk(req.cuenta.id, { logging: false });
        if (typeof actual !== 'string' || Buffer.byteLength(actual) > 72 || !await bcrypt.compare(actual, cuenta.password)) {
            return res.status(400).json({ message: 'La contraseña actual es incorrecta.' });
        }
        if (actual === password) {
            return res.status(400).json({ message: 'Elige una contraseña diferente.' });
        }
        const hash = await bcrypt.hash(password, 12);
        const { token, sesion, vence } = nuevaSesion();
        const [cambios] = await Usuario.update({ password: hash, temporal: false, sesion, vence, ...sinRecuperacion }, {
            where: { id: cuenta.id, activo: true, sesion: req.sesion }, logging: false
        });
        if (!cambios) {
            return res.status(401).json({ message: 'Vuelve a iniciar sesión.' });
        }
        res.cookie(cookie, token, { ...opciones(), maxAge: duracion }).json({ ...publicar(cuenta), vence });
    } catch (error) {
        console.error('Error al cambiar la contraseña', error.name);
        res.status(500).json({ message: 'Error al cambiar la contraseña.' });
    }
}

const listarUsuarios = async (req, res) => {
    try {
        const cuentas = await Usuario.findAll({ order: [['nombre', 'ASC']], logging: false });
        res.json(cuentas.map(publicar));
    } catch (error) {
        console.error('Error al obtener los usuarios', error.name);
        res.status(500).json({ message: 'Error al obtener los usuarios.' });
    }
}

const crearUsuario = async (req, res) => {
    try {
        const { nombre, password } = req.body ?? {};
        const correo = normalizar(req.body?.correo);
        if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 100 ||
            !correoValido(correo)) {
            return res.status(400).json({ message: 'Revisa el nombre y el correo.' });
        }
        if (!validarClave(password)) {
            return res.status(400).json({ message: requisito });
        }
        const cuenta = await Usuario.create({
            nombre: nombre.trim(), correo, password: await bcrypt.hash(password, 12), rol: 'usuario', temporal: false
        }, { logging: false });
        res.status(201).json(publicar(cuenta));
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({ message: 'Ese correo ya está registrado.' });
        }
        console.error('Error al crear el usuario', error.name);
        res.status(500).json({ message: 'Error al crear el usuario.' });
    }
}

const cambiarEstado = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const activo = req.body?.activo;
        if (!Number.isSafeInteger(id) || id === req.cuenta.id || typeof activo !== 'boolean') {
            return res.status(400).json({ message: 'No se puede modificar esta cuenta.' });
        }
        const [cambios] = await Usuario.update({ activo, sesion: null, vence: null, ...sinRecuperacion }, {
            where: { id, activo: !activo }, logging: false
        });
        if (!cambios) {
            return res.status(409).json({ message: 'Actualiza la lista de usuarios.' });
        }
        res.sendStatus(204);
    } catch (error) {
        console.error('Error al cambiar el estado del usuario', error.name);
        res.status(500).json({ message: 'Error al cambiar el estado del usuario.' });
    }
}

export {
    iniciarSesion,
    solicitarRecuperacion,
    restablecerClave,
    verificarSesion,
    soloAdmin,
    perfil,
    cerrarSesion,
    cambiarClave,
    listarUsuarios,
    crearUsuario,
    cambiarEstado
}
