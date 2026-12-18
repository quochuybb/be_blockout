const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const User = sequelize.define('User', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
    },
    username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
    },
    password_hash: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    current_level: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
    },
    highest_level: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
    },
    coins: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    mmr: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1000,
    },
    wins: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    losses: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    progress_data: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
}, {
    tableName: 'users',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
});

module.exports = User;
