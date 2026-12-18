const { Op } = require('sequelize');
const User = require('../models/user.model');

const getLeaderboard = async (userId, limit = 20) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const topUsers = await User.findAll({
        attributes: ['id', 'username', 'mmr', 'wins', 'losses', 'highest_level'],
        order: [
            ['mmr', 'DESC'],
            ['wins', 'DESC'],
            ['id', 'ASC'],
        ],
        limit: safeLimit,
    });

    const leaderboard = topUsers.map((u, idx) => ({
        rank: idx + 1,
        username: u.username,
        mmr: u.mmr,
        wins: u.wins,
        losses: u.losses,
        highest_level: u.highest_level,
    }));

    const me = await User.findByPk(userId, {
        attributes: ['id', 'username', 'mmr', 'wins', 'losses', 'highest_level'],
    });

    let myRank = 0;
    if (me) {
        const higherCount = await User.count({
            where: {
                [Op.or]: [
                    { mmr: { [Op.gt]: me.mmr } },
                    {
                        mmr: me.mmr,
                        wins: { [Op.gt]: me.wins },
                    },
                ],
            },
        });
        myRank = higherCount + 1;
    }

    return {
        leaderboard,
        myRank,
        myStats: me ? {
            rank: myRank,
            username: me.username,
            mmr: me.mmr,
            wins: me.wins,
            losses: me.losses,
            highest_level: me.highest_level,
        } : null,
    };
};

module.exports = {
    getLeaderboard,
};
