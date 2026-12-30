import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import Usuario from './Usuario.js';

const Envio = db.define('envios', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tipo: { type: DataTypes.ENUM('TMEC', 'NO_TMEC'), allowNull: false },
    usuario_id: { type: DataTypes.INTEGER, allowNull: false },
    guia: { type: DataTypes.STRING(80), unique: true },
    fecha_envio: { type: DataTypes.DATE },
    revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
}, {
    tableName: 'envios',
    timestamps: false,
    indexes: [{ fields: ['usuario_id', 'tipo', 'fecha_envio'] }, { fields: ['fecha_envio'] }]
});

Envio.belongsTo(Usuario, { as: 'operador', foreignKey: 'usuario_id', onDelete: 'RESTRICT' });

export default Envio;
