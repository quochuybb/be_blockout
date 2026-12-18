const playerService = require('../services/player.service');

const getMyData = async (req, res) => {
    try {
        const userId = req.user.userId;
        const playerData = await playerService.getPlayerData(userId);
        return res.status(200).json(playerData);
    } catch (error) {
        if (error.message === 'User not found') {
            return res.status(404).json({ message: error.message });
        }
        console.error('Get player data error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

const saveProgress = async (req, res) => {
    try {
        const userId = req.user.userId;
        const { current_level, coins, progress_data } = req.body;

        const updatedUser = await playerService.saveProgress(userId, current_level, coins, progress_data);
        return res.status(200).json({
            message: 'Progress saved successfully',
            user: updatedUser,
        });
    } catch (error) {
        if (error.message === 'Invalid current_level' || error.message === 'Invalid coins') {
            return res.status(400).json({ message: error.message });
        }
        if (error.message === 'User not found') {
            return res.status(404).json({ message: error.message });
        }
        console.error('Save progress error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

module.exports = {
    getMyData,
    saveProgress,
};
