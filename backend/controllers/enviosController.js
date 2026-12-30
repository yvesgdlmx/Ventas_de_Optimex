import { Op } from 'sequelize';
import db from '../config/db.js';
import FolioEnvio from '../models/FolioEnvio.js';
import Usuario from '../models/Usuario.js';
import Envio from '../models/Envio.js';
import DetalleEnvio from '../models/DetalleEnvio.js';
import validator from 'validator';
import smtp from '../config/correo.js';
import generarPdfEnvio from '../pdf/envio.js';

const charolaModificada = 'La charola cambió. Actualiza la vista y revisa los trabajos antes de continuar.';
const categorias = { TMEC: 'T-MEC', NO_TMEC: 'NO T-MEC' };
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
            const abiertas = await bloquearCharolas(req.cuenta.id, transaction);
            let envio = abiertas.find(item => item.tipo === tipo);
            if ((envio?.id ?? null) !== id || (envio?.revision ?? 0) !== revision || envio?.guia) return null;
            const repetido = await DetalleEnvio.findOne({
                where: { envio_id: abiertas.map(item => item.id), trabajo }, transaction
            });
            if (repetido) return { duplicado: true };
            if (!envio) envio = await Envio.create({ usuario_id: req.cuenta.id, tipo }, { transaction });
            const detalle = await DetalleEnvio.create({ envio_id: envio.id, trabajo }, { transaction });
            await envio.update({ revision: revision + 1 }, { transaction });
            return { id: envio.id, revision: envio.revision, detalle };
        });
        if (!resultado) return res.status(409).json({ message: charolaModificada });
        if (resultado.duplicado) return res.status(409).json({ message: 'El trabajo ' + trabajo + ' ya está en este envío.' });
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

// Serializa la apertura y el cierre de las dos charolas entre pestañas.
const bloquearCharolas = async (usuario_id, transaction) => {
    await Usuario.findByPk(usuario_id, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
    return Envio.findAll({
        where: { usuario_id, fecha_envio: null }, transaction, lock: transaction.LOCK.UPDATE
    });
};

const guardarEnvio = async (req, res) => {
    const { charolas } = req.body ?? {};
    const usuario_id = req.cuenta.id;
    try {
        const resultado = await db.transaction(async transaction => {
            const abiertas = await bloquearCharolas(usuario_id, transaction);
            const detalles = await DetalleEnvio.findAll({
                attributes: ['envio_id', 'trabajo'], where: { envio_id: abiertas.map(item => item.id) }, transaction
            });
            const ids = {};
            for (const tipo of Object.keys(categorias)) {
                const actual = abiertas.find(item => item.tipo === tipo);
                const vista = charolas?.[tipo];
                if (!vista || vista.id !== (actual?.id ?? null) || vista.revision !== (actual?.revision ?? 0) ||
                    vista.guia !== (actual?.guia ?? null)) return { error: charolaModificada };
                if (!actual || !detalles.some(item => item.envio_id === actual.id)) continue;
                if (!actual.guia) return { error: 'Falta la guía de ' + categorias[tipo] + '.' };
                ids[tipo] = actual.id;
            }
            if (!detalles.length) return { error: 'Agrega al menos un trabajo al envío.' };
            if (new Set(detalles.map(item => item.trabajo)).size !== detalles.length) {
                return { error: 'Hay trabajos repetidos entre las dos charolas. Retira los duplicados.' };
            }
            const fecha_envio = new Date();
            const folio = await FolioEnvio.create({
                usuario_id, fecha_envio, tmec_id: ids.TMEC, no_tmec_id: ids.NO_TMEC
            }, { transaction });
            await Envio.update({ fecha_envio }, { where: { id: Object.values(ids) }, transaction });
            return { id: folio.id, cantidad: detalles.length };
        });
        if (resultado.error) return res.status(409).json({ message: resultado.error });
        res.json(resultado);
    } catch (error) {
        console.error('Error al guardar envío', error.name);
        res.status(500).json({ message: 'Revisa el historial antes de volver a guardar.' });
    }
};

const incluirSecciones = [operador, ...Object.keys(categorias).map(as => ({
    model: Envio, as, attributes: ['id', 'guia']
}))];

const presentarEnvio = (folio, cantidades) => {
    const secciones = Object.entries(categorias).map(([tipo, nombre]) => {
        const caja = folio[tipo];
        const seccion = { tipo, nombre, guia: caja?.guia ?? null };
        if (cantidades) {
            seccion.cantidad = cantidades.find(item => item.envio_id === caja?.id)?.count ?? 0;
        } else {
            seccion.trabajos = caja?.trabajos ?? [];
            seccion.cantidad = seccion.trabajos.length;
        }
        return seccion;
    });
    const cantidad = secciones.reduce((total, item) => total + item.cantidad, 0);
    return { id: folio.id, fecha_envio: folio.fecha_envio, operador: folio.operador, cantidad, secciones };
};

const obtenerEnvios = async (req, res) => {
    const pagina = Number(req.query.pagina || 1);
    const buscar = String(req.query.buscar || '').replace(/\s/g, '').toUpperCase();
    if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 1000000 || buscar.length > 80) {
        return res.status(400).json({ message: 'Revisa los filtros.' });
    }
    try {
        const filtro = {};
        if (buscar) {
            const detalles = await DetalleEnvio.findAll({
                attributes: ['envio_id'], where: { trabajo: buscar }, raw: true
            });
            const ids = detalles.map(d => d.envio_id);
            const caja = await Envio.findOne({ attributes: ['id'], where: { guia: buscar } });
            if (caja) ids.push(caja.id);
            filtro[Op.or] = [{ tmec_id: ids }, { no_tmec_id: ids }];
        }
        const { count, rows } = await FolioEnvio.findAndCountAll({
            where: filtro, include: incluirSecciones,
            order: [['fecha_envio', 'DESC'], ['id', 'DESC']], limit: 10, offset: (pagina - 1) * 10
        });
        const cantidades = await DetalleEnvio.count({
            where: { envio_id: rows.flatMap(item => [item.tmec_id, item.no_tmec_id]).filter(Boolean) }, group: ['envio_id']
        });
        const envios = rows.map(folio => presentarEnvio(folio, cantidades));
        res.json({ envios, total: count });
    } catch (error) {
        console.error('Error al consultar envíos', error.name);
        res.status(500).json({ message: 'No se pudo cargar el historial.' });
    }
};

const buscarEnvioGuardado = async id => {
    const folio = await FolioEnvio.findByPk(id, {
        include: incluirSecciones.map(item => item.model === Envio ? {
            ...item, include: [{ ...trabajos, separate: true, order: [['id', 'ASC']] }]
        } : item)
    });
    return folio && presentarEnvio(folio);
};

const destinatariosEnvio = () => {
    const lista = (process.env.ENVIO_DESTINATARIO || '').split(/[,;]/)
        .map(direccion => direccion.trim().toLowerCase()).filter(Boolean);
    return [...new Set(lista)];
};

const obtenerEnvio = async (req, res) => {
    const { id } = req.params;
    try {
        const envio = await buscarEnvioGuardado(id);
        if (!envio) return res.status(404).json({ message: 'Envío no encontrado.' });
        res.json({ ...envio, destinatario: destinatariosEnvio().join(', ') });
    } catch (error) {
        console.error('Error al consultar envío', error.name);
        res.status(500).json({ message: 'No se pudo consultar el envío.' });
    }
};

const procesandoCorreo = new Set();

const enviarEnvioPorCorreo = async (req, res) => {
    const { id } = req.params;
    const destinos = destinatariosEnvio();
    if (!/^[1-9]\d*$/.test(id)) return res.status(400).json({ message: 'Envío inválido.' });
    if (!smtp) {
        return res.status(503).json({ message: 'Falta configurar el servicio de correo en el servidor.' });
    }
    if (!destinos.length || destinos.some(direccion => !validator.isEmail(direccion))) {
        return res.status(503).json({ message: 'Revisa las direcciones de ENVIO_DESTINATARIO. No se envió el PDF.' });
    }
    if (req.body?.destinatario !== destinos.join(', ')) {
        return res.status(409).json({ message: 'Actualiza el envío para confirmar los destinatarios.' });
    }
    if (procesandoCorreo.has(id)) {
        return res.status(409).json({ message: 'Ya se está enviando este PDF.' });
    }
    procesandoCorreo.add(id);
    try {
        const envio = await buscarEnvioGuardado(id);
        if (!envio) return res.status(404).json({ message: 'Envío no encontrado.' });
        const archivo = await generarPdfEnvio(envio);
        const resumen = envio.secciones.map(item => item.nombre + ' · ' +
            (item.guia ? 'Guía ' + item.guia + ' · Trabajos: ' + item.cantidad : 'Sin trabajos')).join('\n');
        const direcciones = destinos.map(address => ({ address }));
        const resultado = await smtp.sendMail({
            ...(destinos.length === 1 ? { to: direcciones } : { bcc: direcciones }),
            subject: 'SATX LAB · Envío #' + id,
            text: 'Adjuntamos el detalle del envío #' + id + '.\n\n' + resumen +
                '\nTotal de trabajos: ' + envio.cantidad + '\n\nSATX LAB',
            attachments: [{ filename: 'envio_' + id + '.pdf', content: archivo, contentType: 'application/pdf' }]
        });
        if (resultado.rejected?.length) {
            return res.status(502).json({
                message: 'El servidor aceptó ' + resultado.accepted.length + ' de ' + destinos.length +
                    ' destinatarios. Rechazó a ' + resultado.rejected.join(', ') + '. Reenviar repetirá el correo para quienes ya lo recibieron.'
            });
        }
        res.json({ message: 'PDF enviado a ' + destinos.join(', ') + '.' });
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
