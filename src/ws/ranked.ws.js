const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/user.model');
const MatchHistory = require('../models/match.model');

const TOTAL_RACE_MAPS = 5;
const BOT_FALLBACK_WAIT_MS = 10000;
const WIN_MMR_DELTA = 25;
const LOSS_MMR_DELTA = -15;
const WIN_COINS_REWARD = 100;

const waitingQueue = new Map();
const activeRooms = new Map();
const userRoomMap = new Map();

let wssInstance = null;
let matchmakingInterval = null;

const sendJson = (ws, payload) => {
    if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify(payload));
    }
};

const pickRandomFiveMaps = (poolA, poolB) => {
    const basePool = Array.isArray(poolA) && poolA.length > 0 ? poolA : [1, 2, 3, 4, 5];
    let sharedPool = basePool;

    if (Array.isArray(poolB) && poolB.length > 0) {
        const setB = new Set(poolB);
        const intersection = basePool.filter((lvl) => setB.has(lvl));
        if (intersection.length > 0) {
            sharedPool = intersection;
        }
    }

    const shuffled = [...sharedPool];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const result = [];
    while (result.length < TOTAL_RACE_MAPS) {
        const nextBatch = [...shuffled];
        for (const lvl of nextBatch) {
            if (result.length < TOTAL_RACE_MAPS) {
                result.push(lvl);
            }
        }
    }
    return result;
};

const removeFromQueue = (userId) => {
    waitingQueue.delete(userId);
};

const cleanupRoomTimers = (room) => {
    if (room.botTimer) {
        clearTimeout(room.botTimer);
        room.botTimer = null;
    }
};

const finishMatch = async (room, winnerKey, reason) => {
    if (!room || room.finished) {
        return;
    }
    room.finished = true;
    cleanupRoomTimers(room);

    activeRooms.delete(room.roomId);
    if (room.p1 && !room.p1.isBot) userRoomMap.delete(room.p1.userId);
    if (room.p2 && !room.p2.isBot) userRoomMap.delete(room.p2.userId);

    const durationMs = Date.now() - room.startedAt;
    const winnerParticipant = winnerKey === 'p1' ? room.p1 : room.p2;
    const loserParticipant = winnerKey === 'p1' ? room.p2 : room.p1;

    const resultsByKey = {};

    const applyOutcome = async (participant, key, didWin) => {
        if (!participant || participant.isBot) {
            return;
        }

        const mmrDelta = didWin ? WIN_MMR_DELTA : LOSS_MMR_DELTA;
        const rewardCoins = didWin ? WIN_COINS_REWARD : 0;

        try {
            const dbUser = await User.findByPk(participant.userId);
            if (dbUser) {
                dbUser.mmr = Math.max(0, (dbUser.mmr ?? 1000) + mmrDelta);
                dbUser.coins = Math.max(0, (dbUser.coins || 0) + rewardCoins);
                if (didWin) {
                    dbUser.wins = (dbUser.wins || 0) + 1;
                } else {
                    dbUser.losses = (dbUser.losses || 0) + 1;
                }
                await dbUser.save();

                resultsByKey[key] = {
                    newMmr: dbUser.mmr,
                    newCoins: dbUser.coins,
                    mmrDelta,
                    rewardCoins,
                };
            }
        } catch (err) {
            console.error('[RankedWS] Failed to update player stats:', err.message);
        }
    };

    await applyOutcome(winnerParticipant, winnerKey, true);
    await applyOutcome(loserParticipant, winnerKey === 'p1' ? 'p2' : 'p1', false);

    try {
        await MatchHistory.create({
            room_id: room.roomId,
            player1_id: room.p1.userId,
            player2_id: room.p2.isBot ? null : room.p2.userId,
            player2_name: room.p2.username,
            winner_id: winnerParticipant.isBot ? null : winnerParticipant.userId,
            map_sequence: JSON.stringify(room.maps),
            duration_ms: durationMs,
        });
    } catch (err) {
        console.error('[RankedWS] Failed to save match history:', err.message);
    }

    const notifyPlayer = (participant, other, key, didWin) => {
        if (!participant || participant.isBot || !participant.ws) {
            return;
        }

        const outcome = resultsByKey[key] || {
            newMmr: participant.mmr,
            newCoins: 0,
            mmrDelta: didWin ? WIN_MMR_DELTA : LOSS_MMR_DELTA,
            rewardCoins: didWin ? WIN_COINS_REWARD : 0,
        };

        sendJson(participant.ws, {
            type: 'match_finished',
            roomId: room.roomId,
            won: didWin,
            reason,
            mmrDelta: outcome.mmrDelta,
            newMmr: outcome.newMmr,
            rewardCoins: outcome.rewardCoins,
            newCoins: outcome.newCoins,
            yourCleared: participant.cleared,
            opponentCleared: other.cleared,
        });
    };

    notifyPlayer(room.p1, room.p2, 'p1', winnerKey === 'p1');
    notifyPlayer(room.p2, room.p1, 'p2', winnerKey === 'p2');
};

const scheduleNextBotClear = (room) => {
    if (room.finished || !room.p2.isBot) {
        return;
    }

    const nextStageIndex = room.p2.cleared;
    if (nextStageIndex >= room.maps.length) {
        return;
    }

    const mapLevel = room.maps[nextStageIndex] || 1;
    const delayMs = Math.round((9500 + mapLevel * 1800) + Math.random() * 2500);

    room.botTimer = setTimeout(() => {
        if (room.finished) {
            return;
        }

        room.p2.cleared++;
        sendJson(room.p1.ws, {
            type: 'opponent_progress',
            roomId: room.roomId,
            opponentCleared: room.p2.cleared,
            totalMaps: TOTAL_RACE_MAPS,
        });

        if (room.p2.cleared >= TOTAL_RACE_MAPS) {
            finishMatch(room, 'p2', 'opponent_finished');
        } else {
            scheduleNextBotClear(room);
        }
    }, delayMs);
};

const createMatchRoom = (entry1, entry2, isBotMatch = false) => {
    const roomId = `room_${crypto.randomBytes(6).toString('hex')}`;
    const maps = pickRandomFiveMaps(entry1.availableLevels, isBotMatch ? null : entry2.availableLevels);

    const room = {
        roomId,
        maps,
        startedAt: Date.now(),
        finished: false,
        botTimer: null,
        p1: {
            userId: entry1.userId,
            username: entry1.username,
            mmr: entry1.mmr,
            ws: entry1.ws,
            cleared: 0,
            isBot: false,
        },
        p2: isBotMatch
            ? {
                userId: null,
                username: `BlockBot_${Math.floor(100 + Math.random() * 899)}`,
                mmr: Math.max(800, entry1.mmr + Math.floor(-40 + Math.random() * 80)),
                ws: null,
                cleared: 0,
                isBot: true,
            }
            : {
                userId: entry2.userId,
                username: entry2.username,
                mmr: entry2.mmr,
                ws: entry2.ws,
                cleared: 0,
                isBot: false,
            },
    };

    activeRooms.set(roomId, room);
    userRoomMap.set(room.p1.userId, roomId);
    if (!room.p2.isBot) {
        userRoomMap.set(room.p2.userId, roomId);
    }

    sendJson(room.p1.ws, {
        type: 'match_found',
        roomId,
        opponentName: room.p2.username,
        opponentMmr: room.p2.mmr,
        isBot: room.p2.isBot,
        maps,
        totalMaps: TOTAL_RACE_MAPS,
    });

    if (!room.p2.isBot) {
        sendJson(room.p2.ws, {
            type: 'match_found',
            roomId,
            opponentName: room.p1.username,
            opponentMmr: room.p1.mmr,
            isBot: false,
            maps,
            totalMaps: TOTAL_RACE_MAPS,
        });
    } else {
        scheduleNextBotClear(room);
    }
};

const runMatchmakingTick = () => {
    if (waitingQueue.size === 0) {
        return;
    }

    const now = Date.now();
    const candidates = Array.from(waitingQueue.values()).filter((e) => e.ws && e.ws.readyState === 1);

    const matchedIds = new Set();

    for (let i = 0; i < candidates.length; i++) {
        const p1 = candidates[i];
        if (matchedIds.has(p1.userId)) continue;

        for (let j = i + 1; j < candidates.length; j++) {
            const p2 = candidates[j];
            if (matchedIds.has(p2.userId) || p1.userId === p2.userId) continue;

            const wait1 = now - p1.queuedAt;
            const wait2 = now - p2.queuedAt;
            const maxDiff = 150 + Math.floor(Math.max(wait1, wait2) / 3000) * 100;

            if (Math.abs(p1.mmr - p2.mmr) <= maxDiff) {
                matchedIds.add(p1.userId);
                matchedIds.add(p2.userId);
                removeFromQueue(p1.userId);
                removeFromQueue(p2.userId);
                createMatchRoom(p1, p2, false);
                break;
            }
        }
    }

    for (const p1 of candidates) {
        if (matchedIds.has(p1.userId)) continue;
        if (now - p1.queuedAt >= BOT_FALLBACK_WAIT_MS) {
            matchedIds.add(p1.userId);
            removeFromQueue(p1.userId);
            createMatchRoom(p1, null, true);
        }
    }
};

const handleSocketMessage = async (ws, user, rawMsg) => {
    let data;
    try {
        data = JSON.parse(rawMsg.toString());
    } catch {
        return;
    }

    if (!data || !data.type) {
        return;
    }

    if (data.type === 'find_match') {
        const existingRoomId = userRoomMap.get(user.userId);
        if (existingRoomId && activeRooms.has(existingRoomId)) {
            return;
        }

        const dbUser = await User.findByPk(user.userId, { attributes: ['id', 'username', 'mmr'] });
        if (!dbUser) {
            sendJson(ws, { type: 'error', message: 'User not found.' });
            return;
        }

        waitingQueue.set(user.userId, {
            userId: dbUser.id,
            username: dbUser.username,
            mmr: dbUser.mmr ?? 1000,
            ws,
            queuedAt: Date.now(),
            availableLevels: Array.isArray(data.availableLevelNumbers) ? data.availableLevelNumbers : [1, 2, 3, 4, 5],
        });

        sendJson(ws, {
            type: 'searching',
            waitSeconds: Math.round(BOT_FALLBACK_WAIT_MS / 1000),
        });
    } else if (data.type === 'cancel_match') {
        removeFromQueue(user.userId);
        sendJson(ws, { type: 'search_cancelled' });
    } else if (data.type === 'level_cleared') {
        const roomId = data.roomId || userRoomMap.get(user.userId);
        const room = activeRooms.get(roomId);
        if (!room || room.finished) {
            return;
        }

        const isP1 = room.p1.userId === user.userId;
        const selfKey = isP1 ? 'p1' : 'p2';
        const self = isP1 ? room.p1 : room.p2;
        const other = isP1 ? room.p2 : room.p1;

        if (self.userId !== user.userId) {
            return;
        }

        const reportedCleared = Math.min(TOTAL_RACE_MAPS, Math.max(self.cleared + 1, Number(data.stageIndex) + 1 || self.cleared + 1));
        self.cleared = reportedCleared;

        sendJson(self.ws, {
            type: 'your_progress',
            roomId,
            cleared: self.cleared,
            totalMaps: TOTAL_RACE_MAPS,
        });

        if (!other.isBot) {
            sendJson(other.ws, {
                type: 'opponent_progress',
                roomId,
                opponentCleared: self.cleared,
                totalMaps: TOTAL_RACE_MAPS,
            });
        }

        if (self.cleared >= TOTAL_RACE_MAPS) {
            await finishMatch(room, selfKey, 'completed');
        }
    } else if (data.type === 'forfeit') {
        const roomId = data.roomId || userRoomMap.get(user.userId);
        const room = activeRooms.get(roomId);
        if (!room || room.finished) {
            return;
        }

        const winnerKey = room.p1.userId === user.userId ? 'p2' : 'p1';
        await finishMatch(room, winnerKey, 'forfeit');
    }
};

const handleSocketClose = async (ws, userId) => {
    const queued = waitingQueue.get(userId);
    if (queued && queued.ws === ws) {
        removeFromQueue(userId);
    }

    const roomId = userRoomMap.get(userId);
    if (!roomId) {
        return;
    }

    const room = activeRooms.get(roomId);
    if (!room || room.finished) {
        return;
    }

    const isP1 = room.p1.userId === userId;
    if ((isP1 && room.p1.ws === ws) || (!isP1 && room.p2.ws === ws)) {
        const winnerKey = isP1 ? 'p2' : 'p1';
        await finishMatch(room, winnerKey, 'opponent_disconnected');
    }
};

const initRankedWebSocket = (httpServer) => {
    wssInstance = new WebSocketServer({ server: httpServer, path: '/ws' });

    wssInstance.on('connection', (ws, req) => {
        let token = null;
        try {
            const url = new URL(req.url, 'http://localhost');
            token = url.searchParams.get('token');
        } catch {
            ws.close(1008, 'Invalid URL');
            return;
        }

        if (!token) {
            ws.close(1008, 'Missing token');
            return;
        }

        jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
            if (err || !decoded || !decoded.userId) {
                ws.close(1008, 'Invalid token');
                return;
            }

            const user = { userId: decoded.userId, username: decoded.username };
            sendJson(ws, { type: 'connected', username: user.username });

            ws.on('message', (msg) => handleSocketMessage(ws, user, msg));
            ws.on('close', () => handleSocketClose(ws, user.userId));
        });
    });

    if (matchmakingInterval) {
        clearInterval(matchmakingInterval);
    }
    matchmakingInterval = setInterval(runMatchmakingTick, 1000);

    console.log('✅ WebSocket Ranked Server attached at /ws');
};

module.exports = {
    initRankedWebSocket,
};
