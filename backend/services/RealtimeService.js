const mongoose = require('mongoose');
const Notification = require('../models/Notification');

// In-memory live client connections & lesson presence registries
// SSE streams: userId -> Set<{ id, res, courseId, lessonId }>
const userStreams = new Map();
// Active presence: `${courseId}:${lessonId}` -> Map<userId, { lastSeenAt: number }>
const lessonPresence = new Map();
const PRESENCE_TTL_MS = 60 * 1000;

function canPersistNotifications() {
    return (
        mongoose.connection.readyState === 1 ||
        Notification.create !== mongoose.Model.create
    );
}

function writeSseFrame(res, eventName, data) {
    try {
        if (res.writableEnded || res.destroyed) return;
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
        // Ignore closed socket writes
    }
}

function pruneAndCountPresence(roomKey) {
    const map = lessonPresence.get(roomKey);
    if (!map) return 0;

    const now = Date.now();
    for (const [uid, info] of map.entries()) {
        if (now - info.lastSeenAt > PRESENCE_TTL_MS) {
            map.delete(uid);
        }
    }
    if (map.size === 0) {
        lessonPresence.delete(roomKey);
        return 0;
    }
    return map.size;
}

function getLessonPresenceCount(courseId, lessonId) {
    if (!courseId || !lessonId) return 0;
    return pruneAndCountPresence(`${courseId}:${lessonId}`);
}

function getCoursePresenceCount(courseId) {
    if (!courseId) return 0;
    const prefix = `${courseId}:`;
    const uniqueUsers = new Set();
    const now = Date.now();

    for (const [key, map] of lessonPresence.entries()) {
        if (!key.startsWith(prefix)) continue;
        for (const [uid, info] of map.entries()) {
            if (now - info.lastSeenAt <= PRESENCE_TTL_MS) {
                uniqueUsers.add(uid);
            }
        }
    }
    return uniqueUsers.size;
}

function emitToUser(userId, eventName, payload) {
    if (!userId) return 0;
    const streams = userStreams.get(String(userId));
    if (!streams || streams.size === 0) return 0;

    let delivered = 0;
    for (const client of streams) {
        writeSseFrame(client.res, eventName, payload);
        delivered += 1;
    }
    return delivered;
}

function emitToCourse(courseId, eventName, payload) {
    if (!courseId) return 0;
    const targetCourse = String(courseId);
    let delivered = 0;

    for (const streams of userStreams.values()) {
        for (const client of streams) {
            if (client.courseId && String(client.courseId) === targetCourse) {
                writeSseFrame(client.res, eventName, payload);
                delivered += 1;
            }
        }
    }
    return delivered;
}

function heartbeatPresence({ userId, courseId, lessonId }) {
    if (!userId || !courseId || !lessonId) {
        return { activeLearners: 0, courseLearners: 0 };
    }

    const roomKey = `${courseId}:${lessonId}`;
    if (!lessonPresence.has(roomKey)) {
        lessonPresence.set(roomKey, new Map());
    }
    lessonPresence.get(roomKey).set(String(userId), { lastSeenAt: Date.now() });

    const activeLearners = pruneAndCountPresence(roomKey);
    const courseLearners = getCoursePresenceCount(courseId);

    emitToCourse(courseId, 'presence:update', {
        courseId: String(courseId),
        lessonId: String(lessonId),
        activeLearners,
        courseLearners
    });

    return { activeLearners, courseLearners };
}

function leavePresence({ userId, courseId, lessonId }) {
    if (!userId || !courseId || !lessonId) return { activeLearners: 0 };

    const roomKey = `${courseId}:${lessonId}`;
    const map = lessonPresence.get(roomKey);
    if (map) {
        map.delete(String(userId));
    }
    const activeLearners = pruneAndCountPresence(roomKey);
    const courseLearners = getCoursePresenceCount(courseId);

    emitToCourse(courseId, 'presence:update', {
        courseId: String(courseId),
        lessonId: String(lessonId),
        activeLearners,
        courseLearners
    });

    return { activeLearners, courseLearners };
}

function registerStreamClient({ userId, courseId = null, lessonId = null, req, res }) {
    const uid = String(userId);
    const clientId = `${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
    }

    const clientEntry = {
        id: clientId,
        res,
        courseId: courseId ? String(courseId) : null,
        lessonId: lessonId ? String(lessonId) : null
    };

    if (!userStreams.has(uid)) {
        userStreams.set(uid, new Set());
    }
    userStreams.get(uid).add(clientEntry);

    writeSseFrame(res, 'connected', {
        userId: uid,
        connectedAt: new Date().toISOString()
    });

    if (courseId && lessonId) {
        const presence = heartbeatPresence({ userId: uid, courseId, lessonId });
        writeSseFrame(res, 'presence:update', {
            courseId: String(courseId),
            lessonId: String(lessonId),
            ...presence
        });
    }

    const pingInterval = setInterval(() => {
        writeSseFrame(res, 'ping', { ts: Date.now() });
    }, 25000);
    if (typeof pingInterval.unref === 'function') {
        pingInterval.unref();
    }

    const cleanup = () => {
        clearInterval(pingInterval);
        const set = userStreams.get(uid);
        if (set) {
            set.delete(clientEntry);
            if (set.size === 0) userStreams.delete(uid);
        }
        if (courseId && lessonId) {
            leavePresence({ userId: uid, courseId, lessonId });
        }
    };

    if (req && typeof req.on === 'function') {
        req.on('close', cleanup);
    }

    return cleanup;
}

/**
 * Persist a notification (when DB/stub active) AND broadcast it in real time to the recipient.
 */
async function dispatchNotification({
    recipientId,
    courseId = null,
    type,
    title,
    message,
    link = '/dashboard'
}) {
    if (!recipientId) return null;

    let savedNotification = {
        _id: new mongoose.Types.ObjectId(),
        recipientId,
        courseId,
        type,
        title,
        message,
        link,
        isRead: false,
        createdAt: new Date()
    };

    if (canPersistNotifications()) {
        try {
            const doc = await Notification.create({
                recipientId,
                courseId,
                type,
                title,
                message,
                link
            });
            savedNotification = typeof doc.toObject === 'function' ? doc.toObject() : doc;
        } catch {
            // Do not fail primary workflow if notification write fails
        }
    }

    emitToUser(recipientId.toString(), 'notification:new', {
        notification: savedNotification
    });

    return savedNotification;
}

module.exports = {
    registerStreamClient,
    heartbeatPresence,
    leavePresence,
    getLessonPresenceCount,
    getCoursePresenceCount,
    emitToUser,
    emitToCourse,
    dispatchNotification
};
