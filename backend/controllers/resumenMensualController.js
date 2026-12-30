import { col, fn, literal, where } from 'sequelize';
import Orders from '../models/Orders.js';
import MermCost from '../models/MermCost.js';

const mesEnvio = fn('MONTH', col('ShipDate'));
const conceptos = {
    lens: 'LensPrice - CoatingsPrice - TintPrice',
    coatings: 'CoatingsPrice',
    clickFee: 'click_fee',
    tint: 'TintPrice'
};

// Solo se usan expresiones fijas en los agregados. Sequelize recibe el año por separado.
const sumas = Object.entries(conceptos).map(([nombre, campo]) => [fn('SUM', literal(campo)), nombre]);

const obtenerResumenMensual = async (req, res) => {
    const { ano } = req.params;
    if (!/^\d{4}$/.test(ano)) {
        return res.status(400).json({ message: 'Año no válido' });
    }
    try {
        const [cobrados, mermas] = await Promise.all([
            Orders.findAll({
                attributes: [[mesEnvio, 'mes'], ...sumas],
                where: where(fn('YEAR', col('ShipDate')), Number(ano)),
                group: [mesEnvio],
                raw: true
            }),
            MermCost.findAll({
                attributes: [[fn('MONTH', col('fecha')), 'mes'], 'suma_cost', 'suma_cost_merm'],
                where: where(fn('YEAR', col('fecha')), Number(ano)),
                raw: true
            })
        ]);
        res.json({ cobrados, mermas });
    } catch (error) {
        console.error('Error al consultar el resumen mensual', error);
        res.status(500).json({ message: 'No se pudo consultar el resumen mensual' });
    }
};

export { obtenerResumenMensual };
