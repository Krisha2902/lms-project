const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const {
    registerStreamClient,
    heartbeatPresence,
    leavePresence
} = require('../services/RealtimeService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

const router = express.Router();

/**
 * GET /api/realtime/stream?token=<jwt>&courseId=...&lessonId=...
 * Live SSE stream supporting real-time notifications, classroom presence, and Q&A updates.
 */
router.get('/stream', async (req, res) => {
    try {
        const token = req.query.token;
        if (!token || typeof token !== 'string') {
            return sendError(res, 401, 'Missing authentication token for real-time stream');
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch {
            return sendError(res, 401, 'Invalid or expired real-time stream token');
        }

        const user = await User.findById(decoded.id).select('_id isActive').lean();
        if (!user || !user.isActive) {
            return sendError(res, 401, 'Inactive or non-existent user');
        }

        registerStreamClient({
            userId: user._id.toString(),
            courseId: req.query.courseId || null,
            lessonId: req.query.lessonId || null,
            req,
            res
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to establish real-time stream', error);
    }
});

/**
 * POST /api/realtime/presence/heartbeat
 */
router.post('/presence/heartbeat', protect, (req, res) => {
    const { courseId, lessonId } = req.body || {};
    if (!courseId || !lessonId) {
        return sendError(res, 400, 'courseId and lessonId are required');
    }
    const counts = heartbeatPresence({
        userId: req.user._id.toString(),
        courseId,
        lessonId
    });
    return sendSuccess(res, 200, 'Classroom presence synced', counts);
});

/**
 * POST /api/realtime/presence/leave
 */
router.post('/presence/leave', protect, (req, res) => {
    const { courseId, lessonId } = req.body || {};
    if (!courseId || !lessonId) {
        return sendError(res, 400, 'courseId and lessonId are required');
    }
    const counts = leavePresence({
        userId: req.user._id.toString(),
        courseId,
        lessonId
    });
    return sendSuccess(res, 200, 'Left classroom presence room', counts);
});

module.exports = router;
