import { DataTypes, Op } from 'sequelize';
import db from '../config/db.js';
import Envio from './Envio.js';
import Usuario from './Usuario.js';

const FolioEnvio = db.define('folios_envio', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    usuario_id: { type: DataTypes.INTEGER, allowNull: false },
    fecha_envio: { type: DataTypes.DATE, allowNull: false },
    tmec_id: { type: DataTypes.INTEGER, unique: true },
    no_tmec_id: { type: DataTypes.INTEGER, unique: true }
}, {
    tableName: 'folios_envio',
    timestamps: false,
    indexes: [{ fields: ['fecha_envio'] }]
});

FolioEnvio.belongsTo(Usuario, { as: 'operador', foreignKey: 'usuario_id', onDelete: 'RESTRICT' });
FolioEnvio.belongsTo(Envio, { as: 'TMEC', foreignKey: 'tmec_id', onDelete: 'RESTRICT' });
FolioEnvio.belongsTo(Envio, { as: 'NO_TMEC', foreignKey: 'no_tmec_id', onDelete: 'RESTRICT' });

// Cada envío anterior conserva su propio folio. Los borradores siguen abiertos.
const importarEnviosAnteriores = async () => {
    if (await FolioEnvio.count()) return;
    const anteriores = await Envio.findAll({
        attributes: ['id', 'usuario_id', 'fecha_envio', 'tipo'],
        where: { fecha_envio: { [Op.ne]: null } }, raw: true
    });
    if (anteriores.length) {
        await FolioEnvio.bulkCreate(anteriores.map(({ id, usuario_id, fecha_envio, tipo }) => ({
            id, usuario_id, fecha_envio,
            tmec_id: tipo === 'TMEC' ? id : null,
            no_tmec_id: tipo === 'NO_TMEC' ? id : null
        })), { ignoreDuplicates: true });
    }
};

export { importarEnviosAnteriores };
export default FolioEnvio;
