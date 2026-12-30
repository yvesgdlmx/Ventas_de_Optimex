import { Op } from 'sequelize';
import db from '../config/db.js';
import Usuario from '../models/Usuario.js';
import Envio from '../models/Envio.js';
import DetalleEnvio from '../models/DetalleEnvio.js';
import validator from 'validator';
import smtp from '../config/correo.js';
import generarPdfEnvio from '../pdf/envio.js';

const charolaModificada = 'La charola cambió. Actualiza la vista y revisa los trabajos antes de continuar.';
const trabajos = { model: DetalleEnvio, as: 'trabajos' };
const operador = { model: Usuario, as: 'operador', attributes: ['id', 'nombre'] };

const obtenerCharolas = async (req, res) => {
    try {
        const charolas = await Envio.findAll({
            where: { usuario_id: req.cuenta.id, fecha_envio: null },
            include: [trabajos],
            order: [[trabajos, 'id', 'ASC']]
        });
        res.json(charolas);
    } catch (error) {
        console.error('Error al obtener charolas', error.name);
        res.status(500).json({ message: 'No se pudieron cargar las charolas.' });
    }
};

const agregarTrabajo = async (req, res) => {
    const { tipo, trabajo, id, revision } = req.body ?? {};
    if (!['TMEC', 'NO_TMEC'].includes(tipo) || typeof trabajo !== 'string' || !/^\d{1,50}$/.test(trabajo)) {
        return res.status(400).json({ message: 'Selecciona una charola y escanea un número de trabajo.' });
    }
    try {
        const resultado = await db.transaction(async transaction => {
            // Serializa la apertura de la primera charola del operador entre pestañas.
            await Usuario.findByPk(req.cuenta.id, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
            const filtro = { usuario_id: req.cuenta.id, tipo, fecha_envio: null };
            let envio = await Envio.findOne({ where: filtro, transaction, lock: transaction.LOCK.UPDATE });
            if ((envio?.id ?? null) !== id || (envio?.revision ?? 0) !== revision || envio?.guia) return null;
            if (!envio) envio = await Envio.create(filtro, { transaction });
            const detalle = await DetalleEnvio.create({ envio_id: envio.id, trabajo }, { transaction });
            await envio.update({ revision: revision + 1 }, { transaction });
            return { id: envio.id, revision: envio.revision, detalle };
        });
        if (!resultado) return res.status(409).json({ message: charolaModificada });
        res.status(201).json(resultado);
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({ message: 'El trabajo ' + trabajo + ' ya está en este envío.' });
        }
        console.error('Error al registrar trabajo', error.name);
        res.status(500).json({ message: 'No se pudo registrar el trabajo. Revisa la charola.' });
    }
};

const retirarTrabajo = async (req, res) => {
    const { id, trabajo } = req.params;
    const { revision } = req.body ?? {};
    try {
        const resultado = await db.transaction(async transaction => {
            const envio = await Envio.findOne({
                where: { id, usuario_id: req.cuenta.id, fecha_envio: null, guia: null },
                transaction, lock: transaction.LOCK.UPDATE
            });
            if (!envio || envio.revision !== revision) return null;
            const cantidad = await DetalleEnvio.destroy({ where: { envio_id: envio.id, trabajo }, transaction });
            if (!cantidad) return null;
            await envio.update({ revision: revision + 1 }, { transaction });
            return { revision: envio.revision };
        });
        if (!resultado) return res.status(409).json({ message: charolaModificada });
        res.json(resultado);
    } catch (error) {
        console.error('Error al retirar trabajo', error.name);
        res.status(500).json({ message: 'No se pudo retirar el trabajo.' });
    }
};

const asignarGuia = async (req, res) => {
    const { id } = req.params;
    const { guia, revision } = req.body ?? {};
    const codigo = typeof guia === 'string' ? guia.replace(/\s/g, '').toUpperCase() : '';
    if (guia !== null && !/^[!-~]{1,80}$/.test(codigo)) {
        return res.status(400).json({ message: 'Escanea una guía de hasta 80 caracteres sin espacios.' });
    }
    try {
        const resultado = await db.transaction(async transaction => {
            const envio = await Envio.findOne({
                where: { id, usuario_id: req.cuenta.id, fecha_envio: null },
                transaction, lock: transaction.LOCK.UPDATE
            });
            if (!envio || envio.revision !== revision) return null;
            if (!await DetalleEnvio.count({ where: { envio_id: envio.id }, transaction })) return null;
            await envio.update({ guia: codigo || null, revision: revision + 1 }, { transaction });
            return { guia: envio.guia, revision: envio.revision };
        });
        if (!resultado) return res.status(409).json({ message: charolaModificada });
        res.json(resultado);
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({ message: 'La guía ya está asignada a otra charola o envío.' });
        }
        console.error('Error al asignar guía', error.name);
        res.status(500).json({ message: 'No se pudo actualizar la guía.' });
    }
};

const guardarEnvio = async (req, res) => {
    const { id } = req.params;
    const { revision, guia } = req.body ?? {};
    try {
        const resultado = await db.transaction(async transaction => {
            const envio = await Envio.findOne({
                where: { id, usuario_id: req.cuenta.id, fecha_envio: null },
                transaction, lock: transaction.LOCK.UPDATE
            });
            if (!envio || !envio.guia || envio.guia !== guia || envio.revision !== revision) return null;
            const cantidad = await DetalleEnvio.count({ where: { envio_id: envio.id }, transaction });
            if (!cantidad) return null;
            await envio.update({ fecha_envio: new Date() }, { transaction });
            return { id: envio.id, tipo: envio.tipo, guia, cantidad };
        });
        if (!resultado) return res.status(409).json({ message: charolaModificada });
        res.json(resultado);
    } catch (error) {
        console.error('Error al guardar envío', error.name);
        res.status(500).json({ message: 'Revisa el historial antes de volver a guardar.' });
    }
};

const obtenerEnvios = async (req, res) => {
    const pagina = Number(req.query.pagina || 1);
    const buscar = String(req.query.buscar || '').replace(/\s/g, '').toUpperCase();
    if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 1000000 || buscar.length > 80) {
        return res.status(400).json({ message: 'Revisa los filtros.' });
    }
    try {
        const filtro = { fecha_envio: { [Op.ne]: null } };
        if (buscar) {
            const detalles = await DetalleEnvio.findAll({
                attributes: ['envio_id'], where: { trabajo: buscar }, raw: true
            });
            filtro[Op.or] = [{ guia: buscar }, { id: { [Op.in]: detalles.map(d => d.envio_id) } }];
        }
        const { count, rows } = await Envio.findAndCountAll({
            where: filtro, include: [operador],
            order: [['fecha_envio', 'DESC'], ['id', 'DESC']], limit: 10, offset: (pagina - 1) * 10
        });
        const cantidades = await DetalleEnvio.count({
            where: { envio_id: rows.map(envio => envio.id) }, group: ['envio_id']
        });
        const envios = rows.map(envio => ({
            ...envio.toJSON(), cantidad: cantidades.find(item => item.envio_id === envio.id)?.count ?? 0
        }));
        res.json({ envios, total: count });
    } catch (error) {
        console.error('Error al consultar envíos', error.name);
        res.status(500).json({ message: 'No se pudo cargar el historial.' });
    }
};

const buscarEnvioGuardado = id => Envio.findOne({
    where: { id, fecha_envio: { [Op.ne]: null } },
    include: [operador, trabajos], order: [[trabajos, 'id', 'ASC']]
});

const obtenerEnvio = async (req, res) => {
    const { id } = req.params;
    try {
        const envio = await buscarEnvioGuardado(id);
        if (!envio) return res.status(404).json({ message: 'Envío no encontrado.' });
        res.json({ ...envio.toJSON(), destinatario: process.env.ENVIO_DESTINATARIO });
    } catch (error) {
        console.error('Error al consultar envío', error.name);
        res.status(500).json({ message: 'No se pudo consultar el envío.' });
    }
};

const procesandoCorreo = new Set();

const enviarEnvioPorCorreo = async (req, res) => {
    const { id } = req.params;
    const destino = process.env.ENVIO_DESTINATARIO;
    if (!/^[1-9]\d*$/.test(id)) return res.status(400).json({ message: 'Envío inválido.' });
    if (!smtp || !validator.isEmail(destino || '')) {
        return res.status(503).json({ message: 'Falta configurar el servicio de correo en el servidor.' });
    }
    if (req.body?.destinatario !== destino) {
        return res.status(409).json({ message: 'Actualiza el envío para confirmar el destinatario.' });
    }
    if (procesandoCorreo.has(id)) {
        return res.status(409).json({ message: 'Ya se está enviando este PDF.' });
    }
    procesandoCorreo.add(id);
    try {
        const envio = await buscarEnvioGuardado(id);
        if (!envio) return res.status(404).json({ message: 'Envío no encontrado.' });
        const archivo = await generarPdfEnvio(envio);
        const tipo = envio.tipo === 'TMEC' ? 'T-MEC' : 'NO T-MEC';
        await smtp.sendMail({
            to: { address: destino },
            subject: 'SATX LAB · Envío #' + id + ' · ' + tipo,
            text: 'Adjuntamos el detalle del envío #' + id + ' (' + tipo + ').\n\nGuía: ' + envio.guia +
                '\nTrabajos: ' + envio.trabajos.length + '\n\nSATX LAB',
            attachments: [{ filename: 'envio_' + id + '.pdf', content: archivo, contentType: 'application/pdf' }]
        });
        res.json({ message: 'PDF enviado a ' + destino + '.' });
    } catch (error) {
        console.error('Error al enviar el PDF', error.code || error.name);
        res.status(502).json({ message: 'No se pudo confirmar el envío del correo. Revisa el buzón antes de reintentar.' });
    } finally {
        procesandoCorreo.delete(id);
    }
};

export {
    enviarEnvioPorCorreo,
    obtenerCharolas,
    agregarTrabajo,
    retirarTrabajo,
    asignarGuia,
    guardarEnvio,
    obtenerEnvios,
    obtenerEnvio
};
