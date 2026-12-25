/**
 * Axlero LMS - Day 23 Real-Time Notifications, Live Presence & Announcements Suite
 * Verifies:
 * 1. Instructor-only Announcement Broadcast (`403` for student, `201` for owner) fans out notifications
 * 2. Live SSE stream receives real-time `notification:new`, `announcement:new`, and `presence:update`
 * 3. Active learner presence tracks multiple learners entering & leaving a classroom module
 * 4. Notification Bell API (`GET /api/notifications`, `PATCH /:id/read`, `PATCH /read-all`) enforces ownership & unread counts
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day23_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const { EventEmitter } = require('events');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const { registerStreamClient } = require('../services/RealtimeService');
const app = require('../app');

const STUDENT_1_ID = new mongoose.Types.ObjectId('674500000000000000001101');
const STUDENT_2_ID = new mongoose.Types.ObjectId('674500000000000000001102');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000001103');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000001160');

const student1Token = jwt.sign({ id: STUDENT_1_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const student2Token = jwt.sign({ id: STUDENT_2_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Real-Time Systems & Sockets',
    instructorId: INSTRUCTOR_ID,
    chapters: [
        {
            chapterId: 'ch_23_1',
            title: 'Event Streams',
            order: 1,
            lessons: [{ lessonId: 'les_23_1', title: 'Live Presence Engine', contentType: 'video', order: 1 }]
        }
    ]
};

const announcementStore = [];
const notificationStore = [];

User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_1_ID.toString()) {
        user = { _id: STUDENT_1_ID, name: 'Alex Learner', role: 'student', isActive: true };
    } else if (idStr === STUDENT_2_ID.toString()) {
        user = { _id: STUDENT_2_ID, name: 'Maya Learner', role: 'student', isActive: true };
    } else if (idStr === INSTRUCTOR_ID.toString()) {
        user = { _id: INSTRUCTOR_ID, name: 'Dr. Elena Vance', role: 'instructor', isActive: true };
    }
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

Course.findById = (id) => {
    const found = id.toString() === COURSE_ID.toString() ? sampleCourse : null;
    return {
        select() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Enrollment.find = (query) => {
    const matches =
        query.courseId?.toString() === COURSE_ID.toString()
            ? [{ studentId: STUDENT_1_ID }, { studentId: STUDENT_2_ID }]
            : [];
    return {
        select() {
            return this;
        },
        lean: async () => matches
    };
};

Enrollment.findOne = (query) => {
    const sid = query.studentId?.toString();
    const found =
        query.courseId?.toString() === COURSE_ID.toString() &&
        (sid === STUDENT_1_ID.toString() || sid === STUDENT_2_ID.toString())
            ? { _id: new mongoose.Types.ObjectId(), studentId: query.studentId, courseId: COURSE_ID, status: 'active' }
            : null;
    return { lean: async () => found };
};

Announcement.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() };
    announcementStore.push(created);
    return JSON.parse(JSON.stringify(created));
};

Announcement.find = (query) => {
    const matches = announcementStore.filter(
        (a) => a.courseId.toString() === query.courseId.toString()
    );
    return {
        sort() {
            return {
                lean: async () => [...matches].reverse().map((m) => JSON.parse(JSON.stringify(m)))
            };
        }
    };
};

Notification.insertMany = async (docs) => {
    const inserted = docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }));
    notificationStore.push(...inserted);
    return JSON.parse(JSON.stringify(inserted));
};

Notification.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc, isRead: false, createdAt: new Date() };
    notificationStore.push(created);
    return JSON.parse(JSON.stringify(created));
};

Notification.find = (query) => {
    const matches = notificationStore.filter(
        (n) => n.recipientId.toString() === query.recipientId.toString()
    );
    return {
        sort() {
            return {
                limit() {
                    return {
                        lean: async () => [...matches].reverse().map((m) => JSON.parse(JSON.stringify(m)))
                    };
                }
            };
        }
    };
};

Notification.findById = (id) => {
    const found = notificationStore.find((n) => n._id.toString() === id.toString()) || null;
    return {
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Notification.findByIdAndUpdate = (id, update) => ({
    lean: async () => {
        const target = notificationStore.find((n) => n._id.toString() === id.toString());
        if (!target) return null;
        if (update?.$set) Object.assign(target, update.$set);
        return JSON.parse(JSON.stringify(target));
    }
});

Notification.updateMany = async (query, update) => {
    notificationStore.forEach((n) => {
        if (n.recipientId.toString() === query.recipientId.toString() && update?.$set) {
            Object.assign(n, update.$set);
        }
    });
    return { modifiedCount: notificationStore.length };
};

function invokeRequest(method, url, body = null, headers = {}) {
    return new Promise((resolve) => {
        const start = performance.now();
        const req = new http.IncomingMessage();
        req.method = method;
        req.url = url;
        req.headers = { 'content-type': 'application/json', ...headers };
        if (body !== null) req.body = body;

        let statusCode = 200;
        const res = {
            headersSent: false,
            setHeader() {},
            getHeader() {},
            status(code) {
                statusCode = code;
                return this;
            },
            json(data) {
                this.headersSent = true;
                resolve({
                    status: statusCode,
                    body: data,
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            send(data) {
                this.headersSent = true;
                resolve({ status: statusCode, body: data, latencyMs: Math.round(performance.now() - start) });
            },
            end() {
                this.headersSent = true;
                resolve({ status: statusCode, body: null, latencyMs: Math.round(performance.now() - start) });
            }
        };

        app.handle(req, res);
    });
}

async function runDay23Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 23 REALTIME NOTIFICATIONS & PRESENCE SUITE   ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const s1Auth = { authorization: `Bearer ${student1Token}` };
    const s2Auth = { authorization: `Bearer ${student2Token}` };
    const instAuth = { authorization: `Bearer ${instructorToken}` };

    // Connect Student 1 to a live mock SSE stream
    const mockReq = new EventEmitter();
    const sseChunks = [];
    const mockSseRes = {
        writableEnded: false,
        destroyed: false,
        setHeader() {},
        write(chunk) {
            sseChunks.push(chunk);
        }
    };
    const cleanupStream = registerStreamClient({
        userId: STUDENT_1_ID.toString(),
        courseId: COURSE_ID.toString(),
        lessonId: 'les_23_1',
        req: mockReq,
        res: mockSseRes
    });

    try {
        // RN1: Student blocked from broadcasting announcements (403)
        const studentBroadcast = await invokeRequest(
            'POST',
            `/api/announcements/${COURSE_ID}`,
            { title: 'Hack Broadcast', message: 'Not allowed' },
            s1Auth
        );
        check('RN1: Student blocked from posting announcements (403)', studentBroadcast.status === 403, `Status: ${studentBroadcast.status}`);

        // RN2: Instructor broadcasts announcement -> saved, fanned out to 2 enrolled students, & live SSE receives it
        const broadcastRes = await invokeRequest(
            'POST',
            `/api/announcements/${COURSE_ID}`,
            {
                title: 'Live Office Hours Tonight',
                message: 'Join at 7 PM for WebSocket scaling Q&A.',
                priority: 'important'
            },
            instAuth
        );
        const listAnn = await invokeRequest('GET', `/api/announcements/${COURSE_ID}`, null, s1Auth);
        const sseRaw = sseChunks.join('');
        check(
            'RN2: Instructor broadcast notifies 2 students & streams live SSE notification + announcement',
            broadcastRes.status === 201 &&
                broadcastRes.body?.data?.notifiedStudentsCount === 2 &&
                listAnn.status === 200 &&
                listAnn.body?.data?.count === 1 &&
                sseRaw.includes('event: notification:new') &&
                sseRaw.includes('event: announcement:new'),
            `Notified: ${broadcastRes.body?.data?.notifiedStudentsCount} | SSE Events Received: true`
        );

        // RN3: Live module presence tracks Student 1 + Student 2 entering & Student 2 leaving
        const hb2 = await invokeRequest(
            'POST',
            '/api/realtime/presence/heartbeat',
            { courseId: COURSE_ID.toString(), lessonId: 'les_23_1' },
            s2Auth
        );
        const leave2 = await invokeRequest(
            'POST',
            '/api/realtime/presence/leave',
            { courseId: COURSE_ID.toString(), lessonId: 'les_23_1' },
            s2Auth
        );
        check(
            'RN3: Classroom presence counts 2 concurrent learners -> 1 after leave',
            hb2.status === 200 &&
                hb2.body?.data?.activeLearners === 2 &&
                leave2.status === 200 &&
                leave2.body?.data?.activeLearners === 1,
            `Peak: ${hb2.body?.data?.activeLearners} | AfterLeave: ${leave2.body?.data?.activeLearners}`
        );

        // RN4: Notification Bell GET, ownership guard (403), single mark-read, & mark-all-read
        const s1Notifs = await invokeRequest('GET', '/api/notifications', null, s1Auth);
        const notifId = s1Notifs.body?.data?.notifications?.[0]?._id;
        const otherReadBlocked = await invokeRequest(
            'PATCH',
            `/api/notifications/${notifId}/read`,
            null,
            s2Auth
        );
        const markOne = await invokeRequest(
            'PATCH',
            `/api/notifications/${notifId}/read`,
            null,
            s1Auth
        );
        const markAllS2 = await invokeRequest('PATCH', '/api/notifications/read-all', null, s2Auth);
        const s1After = await invokeRequest('GET', '/api/notifications', null, s1Auth);

        check(
            'RN4: Notification Bell unread toggle, ownership guard (403), & mark-all-read (< 200ms)',
            s1Notifs.status === 200 &&
                s1Notifs.body?.data?.unreadCount === 1 &&
                otherReadBlocked.status === 403 &&
                markOne.status === 200 &&
                markOne.body?.data?.notification?.isRead === true &&
                markAllS2.status === 200 &&
                s1After.body?.data?.unreadCount === 0 &&
                s1Notifs.latencyMs < 200,
            `Unread: 1 -> ${s1After.body?.data?.unreadCount} | Latency: ${s1Notifs.latencyMs}ms`
        );
    } finally {
        mockReq.emit('close');
        cleanupStream();
    }

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay23Tests().catch((err) => {
    console.error('Fatal Day 23 suite error:', err);
    process.exit(1);
});
