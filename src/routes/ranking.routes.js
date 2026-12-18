const express = require('express');
const router = express.Router();
const rankingController = require('../controllers/ranking.controller');
const authenticateToken = require('../middlewares/auth.middleware');

router.use(authenticateToken);
router.get('/leaderboard', rankingController.getLeaderboard);

module.exports = router;
