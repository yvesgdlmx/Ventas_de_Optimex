import { DataTypes } from 'sequelize';
import db from '../config/db.js';

const Usuario = db.define('usuarios_facturacion', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    nombre: { type: DataTypes.STRING(100), allowNull: false },
    correo: { field: 'usuario', type: DataTypes.STRING(254), allowNull: false, unique: true },
    password: { type: DataTypes.STRING(60), allowNull: false },
    rol: { type: DataTypes.ENUM('admin', 'usuario'), allowNull: false, defaultValue: 'usuario' },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    temporal: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    sesion: { type: DataTypes.STRING(64), unique: true },
    recuperacion: { type: DataTypes.STRING(64), unique: true },
    recuperacion_vence: { type: DataTypes.BIGINT },
    vence: { type: DataTypes.BIGINT }
}, {
    tableName: 'usuarios_facturacion',
    timestamps: false,
    defaultScope: { attributes: { exclude: ['password', 'sesion', 'vence', 'recuperacion', 'recuperacion_vence'] } }
});

export default Usuario;
