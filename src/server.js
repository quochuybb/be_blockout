const http = require('http');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { connectDB, sequelize } = require('./config/database');
require('./models/user.model');
require('./models/match.model');

const authRoutes = require('./routes/auth.routes');
const playerRoutes = require('./routes/player.routes');
const rankingRoutes = require('./routes/ranking.routes');
const { initRankedWebSocket } = require('./ws/ranked.ws');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/player', playerRoutes);
app.use('/api/ranking', rankingRoutes);

app.get('/', (req, res) => {
    res.json({ message: 'Welcome to BlockOut Backend API!' });
});

const startServer = async () => {
    try {
        await connectDB();
        await sequelize.sync({ alter: true });

        const httpServer = http.createServer(app);
        initRankedWebSocket(httpServer);

        httpServer.listen(PORT, () => {
            console.log(`🚀 BlockOut HTTP & WebSocket server is running on port ${PORT}.`);
        });
    } catch (error) {
        console.error('Failed to start BlockOut server:', error.message);
        process.exit(1);
    }
};

startServer();
