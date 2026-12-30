import 'dotenv/config';
import db from './config/db.js';
import { importarEnviosAnteriores } from './models/FolioEnvio.js';
import express from 'express';
import cors from 'cors';
import { verificarSesion } from './controllers/usuariosController.js';
import usuariosRoutes from './routes/usuariosRoutes.js';
import enviosRoutes from './routes/enviosRoutes.js';
import ordersRoutes from './routes/ordersRoutes.js';
import mermCostRoutes from './routes/mermCostRoutes.js';
import consumoMaterialRoutes from './routes/consumoMaterialRoutes.js';

const app = express();
const origen = new URL(process.env.FRONTEND_URL).origin;

app.use(cors({ origin: origen, credentials: true }));
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin !== origen && (origin || !['GET', 'HEAD'].includes(req.method))) {
        return res.status(403).json({ message: 'Origen no permitido.' });
    }
    next();
});
app.use(express.json());
app.use('/api/usuarios', usuariosRoutes);
app.use('/api', verificarSesion);
app.use('/api/envios', enviosRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/orders', mermCostRoutes);
app.use('/api/consumo-material', consumoMaterialRoutes);

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 400 || error.status === 413) {
        return res.status(error.status).json({ message: 'Solicitud no válida.' });
    }
    console.error('Error en la API', error.name);
    res.status(500).json({ message: 'No se pudo completar la operación.' });
});

try {
    await db.authenticate();
    await db.sync();
    await importarEnviosAnteriores();
    const port = process.env.PORT || 4000;
    app.listen(port, () => console.log(`Servidor corriendo en el puerto ${port}`));
} catch (error) {
    console.error('No se pudo iniciar la API', error.name);
    process.exitCode = 1;
}
