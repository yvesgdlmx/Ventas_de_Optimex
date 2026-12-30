import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import validator from 'validator';
import bcrypt from 'bcrypt';
import Usuario from './models/Usuario.js';
import db from './config/db.js';

const pedirClave = async () => {
    if (!process.stdin.isTTY) throw new Error('Usa una consola interactiva.');
    const salidaOculta = new Writable({ write(datos, formato, listo) { listo(); } });
    const consola = createInterface({ input: process.stdin, output: salidaOculta, terminal: true, historySize: 0 });
    consola.once('SIGINT', () => consola.close());
    try {
        process.stdout.write('Contraseña definitiva (mínimo 12 caracteres, entrada oculta): ');
        const clave = await consola.question('');
        if (clave.trim().length < 12 || Buffer.byteLength(clave) > 72 || clave.includes('\0')) {
            throw new Error('Usa al menos 12 caracteres y un máximo de 72 bytes.');
        }
        process.stdout.write('\nConfirma la contraseña: ');
        const confirmacion = await consola.question('');
        if (clave !== confirmacion) throw new Error('Las contraseñas no coinciden.');
        return clave;
    } finally {
        consola.close();
        process.stdout.write('\n');
    }
};

const crearAdmin = async () => {
    const correo = process.argv[2]?.trim().toLowerCase() || '';
    if (process.argv.length !== 3 || !validator.isEmail(correo, { allow_utf8_local_part: false })) {
        throw new Error('Usa node crearAdmin.js correo@empresa.com sin incluir la contraseña.');
    }

    await Usuario.sync({ logging: false });
    const cantidad = await Usuario.count({ logging: false });
    const filtro = { correo, rol: 'admin', activo: true, temporal: true };
    const cuenta = cantidad === 1 && await Usuario.unscoped().findOne({
        attributes: ['id', 'correo', 'password'], where: filtro, logging: false
    });
    if (cantidad && (!cuenta || cuenta.correo !== correo)) {
        throw new Error('Ya existen cuentas y no hay un administrador inicial pendiente para ese correo.');
    }

    const clave = await pedirClave();
    if (cuenta && await bcrypt.compare(clave, cuenta.password)) {
        throw new Error('Elige una contraseña diferente de la temporal.');
    }
    const password = await bcrypt.hash(clave, 12);
    if (cuenta) {
        const [cambios] = await Usuario.update({
            password, temporal: false, sesion: null, vence: null, recuperacion: null, recuperacion_vence: null
        }, { where: { ...filtro, id: cuenta.id, password: cuenta.password }, logging: false });
        if (!cambios) throw new Error('La cuenta cambió durante la operación.');
    } else {
        if (await Usuario.count({ logging: false })) throw new Error('Ya se creó una cuenta.');
        await Usuario.create({
            nombre: 'Administrador', correo, rol: 'admin', password, temporal: false
        }, { logging: false });
    }
    console.log('Administrador listo. Inicia sesión con tu correo y contraseña definitiva.');
};

try {
    await crearAdmin();
} catch (error) {
    console.error(error.name === 'Error' ? error.message : 'No se pudo inicializar el administrador. ' + error.name);
    process.exitCode = 1;
} finally {
    await db.close();
}
