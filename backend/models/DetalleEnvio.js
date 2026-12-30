import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import Envio from './Envio.js';

const DetalleEnvio = db.define('detalle_envios', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    envio_id: { type: DataTypes.INTEGER, allowNull: false },
    trabajo: { type: DataTypes.STRING(50), allowNull: false },
    fecha_escaneo: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
    tableName: 'detalle_envios',
    timestamps: false,
    indexes: [{ name: 'trabajo_por_envio', unique: true, fields: ['trabajo', 'envio_id'] }]
});

Envio.hasMany(DetalleEnvio, { as: 'trabajos', foreignKey: 'envio_id', onDelete: 'RESTRICT' });

export default DetalleEnvio;
