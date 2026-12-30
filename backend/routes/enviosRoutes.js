import express from 'express';
import {
    obtenerCharolas,
    agregarTrabajo,
    retirarTrabajo,
    asignarGuia,
    guardarEnvio,
    obtenerEnvios,
    obtenerEnvio,
    enviarEnvioPorCorreo
} from '../controllers/enviosController.js';

const router = express.Router();

router.get('/charolas', obtenerCharolas);
router.post('/trabajos', agregarTrabajo);
router.delete('/:id/trabajos/:trabajo', retirarTrabajo);
router.put('/:id/guia', asignarGuia);
router.post('/:id/guardar', guardarEnvio);
router.post('/:id/correo', enviarEnvioPorCorreo);
router.get('/', obtenerEnvios);
router.get('/:id', obtenerEnvio);

export default router;
