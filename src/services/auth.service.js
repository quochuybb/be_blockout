const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

const sanitizeUser = (user) => ({
    id: user.id,
    username: user.username,
    current_level: user.current_level,
    highest_level: user.highest_level,
    coins: user.coins || 0,
    mmr: user.mmr ?? 1000,
    wins: user.wins || 0,
    losses: user.losses || 0,
    progress_data: user.progress_data || '',
});

const signToken = (user) => {
    return jwt.sign(
        { userId: user.id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
    );
};

const registerUser = async (username, password) => {
    const trimmedUsername = username.trim();
    const existingUser = await User.findOne({ where: { username: trimmedUsername } });
    if (existingUser) {
        throw new Error('Username already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const newUser = await User.create({
        username: trimmedUsername,
        password_hash,
        current_level: 1,
        highest_level: 1,
        coins: 100,
        mmr: 1000,
        wins: 0,
        losses: 0,
        progress_data: '',
    });

    return {
        token: signToken(newUser),
        user: sanitizeUser(newUser),
    };
};

const loginUser = async (username, password) => {
    const trimmedUsername = username.trim();
    const user = await User.findOne({ where: { username: trimmedUsername } });
    if (!user) {
        throw new Error('Invalid username or password');
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
        throw new Error('Invalid username or password');
    }

    return {
        token: signToken(user),
        user: sanitizeUser(user),
    };
};

module.exports = {
    registerUser,
    loginUser,
};
