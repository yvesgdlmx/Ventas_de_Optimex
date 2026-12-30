import express from 'express';
import {
    iniciarSesion,
    solicitarRecuperacion,
    restablecerClave,
    verificarSesion,
    perfil,
    cerrarSesion,
    cambiarClave,
    exigirClaveDefinitiva,
    soloAdmin,
    listarUsuarios,
    crearUsuario,
    cambiarEstado
} from '../controllers/usuariosController.js';

const router = express.Router();

router.post('/login', iniciarSesion);

router.post('/recuperar', solicitarRecuperacion);
router.put('/restablecer', restablecerClave);

router.use(verificarSesion);
router.get('/perfil', perfil);
router.post('/logout', cerrarSesion);
router.put('/password', cambiarClave);

router.use(exigirClaveDefinitiva, soloAdmin);
router.get('/', listarUsuarios);
router.post('/', crearUsuario);
router.patch('/:id/estado', cambiarEstado);

export default router;
