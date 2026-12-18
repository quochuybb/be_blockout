const User = require('../models/user.model');

const getPlayerData = async (userId) => {
    const user = await User.findByPk(userId, {
        attributes: ['id', 'username', 'current_level', 'highest_level', 'coins', 'mmr', 'wins', 'losses', 'progress_data'],
    });

    if (!user) {
        throw new Error('User not found');
    }

    return user;
};

const saveProgress = async (userId, currentLevel, coins, progressData) => {
    const user = await User.findByPk(userId);
    if (!user) {
        throw new Error('User not found');
    }

    if (currentLevel !== undefined && currentLevel !== null) {
        const parsedLevel = Number(currentLevel);
        if (!Number.isInteger(parsedLevel) || parsedLevel < 1) {
            throw new Error('Invalid current_level');
        }
        user.current_level = parsedLevel;
        user.highest_level = Math.max(user.highest_level || 1, parsedLevel);
    }

    if (coins !== undefined && coins !== null) {
        const parsedCoins = Number(coins);
        if (!Number.isInteger(parsedCoins) || parsedCoins < 0) {
            throw new Error('Invalid coins');
        }
        user.coins = parsedCoins;
    }

    if (typeof progressData === 'string') {
        user.progress_data = progressData;
    }

    await user.save();

    return {
        id: user.id,
        username: user.username,
        current_level: user.current_level,
        highest_level: user.highest_level,
        coins: user.coins || 0,
        mmr: user.mmr ?? 1000,
        wins: user.wins || 0,
        losses: user.losses || 0,
        progress_data: user.progress_data || '',
    };
};

module.exports = {
    getPlayerData,
    saveProgress,
};
