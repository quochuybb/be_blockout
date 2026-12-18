const rankingService = require('../services/ranking.service');

const getLeaderboard = async (req, res) => {
    try {
        const userId = req.user.userId;
        const data = await rankingService.getLeaderboard(userId, req.query.limit);
        return res.status(200).json(data);
    } catch (error) {
        console.error('Get leaderboard error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

module.exports = {
    getLeaderboard,
};
