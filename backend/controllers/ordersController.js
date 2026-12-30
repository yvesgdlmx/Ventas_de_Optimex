import { Sequelize, Op } from "sequelize";
import Orders from "../models/Orders.js";

const obtenerRegistros = async (req, res) => {
    
    const registros = await Orders.findAll({})

    res.json({registros})
}

const obtenerRegistrosPorMes = async (req, res) => {
    try {
        const { ano, mes } = req.params;
        if (!/^\d{4}$/.test(ano) || !/^(0?[1-9]|1[0-2])$/.test(mes)) {
            return res.status(400).json({ message: 'Revisa el año y el mes.' });
        }
        const inicio = ano + '-' + mes.padStart(2, '0') + '-01';
        const siguiente = Number(mes) === 12 ? (Number(ano) + 1) + '-01-01' :
            ano + '-' + String(Number(mes) + 1).padStart(2, '0') + '-01';
        const consulta = {
            where: Sequelize.where(Sequelize.col('ShipDate'), {
                [Op.gte]: inicio, [Op.lt]: siguiente
            })
        };
        if (req.query.vista === 'facturas') {
            consulta.attributes = ['ShipDate', 'Patient', 'LensPrice', 'CoatingsPrice', 'TintPrice', 'Poder', 'TAT', 'click_fee'];
            consulta.raw = true;
        }
        const registros = await Orders.findAll(consulta);
        res.json(registros);
    } catch (error) {
        console.error('Error al consultar el mes', error.name);
        res.status(500).json({ message: 'No se pudo cargar el período.' });
    }
}

const obtenerRegistrosPorSemana = async (req, res) => {
    const { ano, mes, semana } = req.params;

    console.log('Año:', ano);
    console.log('Mes:', mes);
    console.log('Semana:', semana);

    const anoInt = parseInt(ano, 10);
    const mesInt = parseInt(mes, 10);
    const semanaInt = parseInt(semana, 10);

    const primerDiaDelMes = new Date(anoInt, mesInt - 1, 1);
    let primerDiaSemana, ultimoDiaSemana;

    if (semanaInt === 5) {
        // Si es la quinta semana, calcular desde el día 29 hasta el último día del mes
        primerDiaSemana = new Date(anoInt, mesInt - 1, 29);
        ultimoDiaSemana = new Date(anoInt, mesInt, 0); // Último día del mes
    } else {
        primerDiaSemana = new Date(primerDiaDelMes.setDate((semanaInt - 1) * 7 + 1));
        ultimoDiaSemana = new Date(primerDiaSemana);
        ultimoDiaSemana.setDate(primerDiaSemana.getDate() + 6);

        // Ajustar el último día si se pasa del mes
        if (ultimoDiaSemana.getMonth() + 1 !== mesInt) {
            ultimoDiaSemana.setMonth(mesInt - 1);
            ultimoDiaSemana.setDate(0); // Último día del mes anterior
        }
    }

    console.log('Primer día de la semana:', primerDiaSemana);
    console.log('Último día de la semana:', ultimoDiaSemana);

    try {
        const registros = await Orders.findAll({
            where: {
                ShipDate: {
                    [Op.between]: [primerDiaSemana, ultimoDiaSemana]
                }
            }
        });
        res.json(registros);
    } catch (error) {
        console.error('Error al obtener los registros:', error);
        res.status(500).json({ message: 'Error al obtener los registros' });
    }
};

const obtenerRegistrosPorRangoFechas = async (req, res) => {
    const { fechaInicio, fechaFin } = req.params;

    // Función para convertir una fecha en formato YYYY-MM-DD a un objeto Date
    const convertirFechaInicio = (fechaStr) => {
        const [year, month, day] = fechaStr.split('-');
        return new Date(year, month - 1, day, 0, 0, 0); // Comienzo del día
    };

    const convertirFechaFin = (fechaStr) => {
        const [year, month, day] = fechaStr.split('-');
        return new Date(year, month - 1, day, 23, 59, 59); // Final del día
    };

    const fechaInicioDate = convertirFechaInicio(fechaInicio);
    const fechaFinDate = convertirFechaFin(fechaFin);

    console.log('Fecha de inicio:', fechaInicioDate);
    console.log('Fecha de fin:', fechaFinDate);

    try {
        const registros = await Orders.findAll({
            where: {
                ShipDate: {
                    [Op.between]: [fechaInicioDate, fechaFinDate]
                }
            }
        });
        res.json(registros);
    } catch (error) {
        console.error('Error al obtener los registros:', error);
        res.status(500).json({ message: 'Error al obtener los registros' });
    }
};

export {
    obtenerRegistros,
    obtenerRegistrosPorMes,
    obtenerRegistrosPorSemana,
    obtenerRegistrosPorRangoFechas
}