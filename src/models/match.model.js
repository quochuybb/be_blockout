const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const MatchHistory = sequelize.define('MatchHistory', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
    },
    room_id: {
        type: DataTypes.STRING(64),
        allowNull: false,
    },
    player1_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
    },
    player2_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
    },
    player2_name: {
        type: DataTypes.STRING(50),
        allowNull: false,
    },
    winner_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
    },
    map_sequence: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    duration_ms: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
}, {
    tableName: 'match_histories',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false,
});

module.exports = MatchHistory;
