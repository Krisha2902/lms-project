/**
 * Axlero LMS - Day 15 Classroom Auto-Resume & Real-Time Sync Benchmark Suite
 * Verifies:
 * 1. Auto-resume (`resumeLessonId`) resolves to the last incomplete lesson on both classroom & student dashboard
 * 2. PATCH /api/progress/current-lesson updates cursor cleanly & rejects locked future lessons (403)
 * 3. Progress update endpoint latency benchmark stays well under < 150ms target
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day15_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000301');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000302');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000360');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Real-Time Classroom Architecture',
    slug: 'real-time-classroom-architecture',
    subtitle: 'Optimistic UI & Auto-Resume',
    category: 'Development',
    level: 'Intermediate',
    price: 0,
    thumbnailUrl: '',
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_rt_1',
            title: 'Core Sync Engine',
            order: 1,
            lessons: [
                { lessonId: 'les_1', title: 'Lesson 1: Architecture', contentType: 'video', durationMinutes: 8, order: 1 },
                { lessonId: 'les_2', title: 'Lesson 2: Optimistic State', contentType: 'article', durationMinutes: 10, order: 2 },
                { lessonId: 'les_3', title: 'Lesson 3: Final Review', contentType: 'quiz', durationMinutes: 12, isFreePreview: false, order: 3 }
            ]
        }
    ]
};

const progressStore = new Map();
const enrollmentDoc = {
    _id: new mongoose.Types.ObjectId(),
    studentId: STUDENT_ID,
    courseId: COURSE_ID,
    status: 'active',
    enrolledAt: new Date(),
    lastAccessedAt: new Date()
};

User.findById = (id) => {
    const user =
        id.toString() === STUDENT_ID.toString()
            ? { _id: STUDENT_ID, name: 'Resume Student', role: 'student', isActive: true }
            : null;
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

Course.findById = (id) => {
    const match = id.toString() === COURSE_ID.toString() ? sampleCourse : null;
    return {
        select() {
            return this;
        },
        lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null)
    };
};

Enrollment.find = () => ({
    populate: () => ({
        sort: () => ({
            lean: async () => [{ ...enrollmentDoc, courseId: JSON.parse(JSON.stringify(sampleCourse)) }]
        })
    })
});

Enrollment.findOne = (query) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
            ? { ...enrollmentDoc }
            : null;
    return { lean: async () => found };
};

Enrollment.findOneAndUpdate = (query, update) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
            ? (() => {
                  if (update?.$set) Object.assign(enrollmentDoc, update.$set);
                  return { ...enrollmentDoc };
              })()
            : null;
    return {
        select: () => ({ lean: async () => found }),
        then: (resolve, reject) => Promise.resolve(found).then(resolve, reject)
    };
};

Progress.find = () => {
    const records = Array.from(progressStore.values()).map((r) => JSON.parse(JSON.stringify(r)));
    return {
        select: () => ({ lean: async () => records })
    };
};

Progress.findOne = (query) => {
    const key = `${query.studentId}:${query.courseId}`;
    const doc = progressStore.get(key) || null;
    const result = doc ? JSON.parse(JSON.stringify(doc)) : null;
    return {
        select() {
            return this;
        },
        lean: async () => result,
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject)
    };
};

Progress.findOneAndUpdate = async (query, update, options = {}) => {
    const key = `${query.studentId}:${query.courseId}`;
    let existing = progressStore.get(key);

    if (!existing) {
        if (!options.upsert) return null;
        existing = {
            _id: new mongoose.Types.ObjectId(),
            ...(update.$setOnInsert || {}),
            ...(update.$set || {}),
            completedLessons: update.$setOnInsert?.completedLessons || [],
            percentage: update.$setOnInsert?.percentage || 0,
            isCompleted: Boolean(update.$setOnInsert?.isCompleted)
        };
        progressStore.set(key, existing);
        return JSON.parse(JSON.stringify(existing));
    }

    const neFilter = query['completedLessons.lessonId']?.$ne;
    if (neFilter && existing.completedLessons.some((l) => l.lessonId === neFilter)) {
        return null;
    }

    if (update.$addToSet?.completedLessons) {
        const item = update.$addToSet.completedLessons;
        if (!existing.completedLessons.some((l) => l.lessonId === item.lessonId)) {
            existing.completedLessons.push(item);
        }
    }

    if (update.$set) {
        Object.assign(existing, update.$set);
    }

    progressStore.set(key, existing);
    return JSON.parse(JSON.stringify(existing));
};

function invokeRequest(method, url, body = null, headers = {}) {
    return new Promise((resolve) => {
        const start = performance.now();
        const req = new http.IncomingMessage();
        req.method = method;
        req.url = url;
        req.headers = { 'content-type': 'application/json', ...headers };
        if (body) req.body = body;

        let statusCode = 200;
        const res = {
            setHeader() {},
            getHeader() {},
            status(code) {
                statusCode = code;
                return this;
            },
            json(data) {
                resolve({ status: statusCode, body: data, latencyMs: Math.round((performance.now() - start) * 100) / 100 });
            },
            send(data) {
                resolve({ status: statusCode, body: data, latencyMs: Math.round((performance.now() - start) * 100) / 100 });
            },
            end() {
                resolve({ status: statusCode, body: null, latencyMs: Math.round((performance.now() - start) * 100) / 100 });
            }
        };

        app.handle(req, res);
    });
}

async function runDay15Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 15 AUTO-RESUME & REAL-TIME SYNC BENCHMARK    ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const auth = { authorization: `Bearer ${studentToken}` };

    // R1: Complete Lesson 1, then move cursor back to completed Lesson 1 — auto-resume should still point to incomplete Lesson 2
    await invokeRequest('POST', '/api/progress/complete-lesson', { courseId: COURSE_ID.toString(), lessonId: 'les_1' }, auth);
    const cursorBack = await invokeRequest('PATCH', '/api/progress/current-lesson', { courseId: COURSE_ID.toString(), lessonId: 'les_1' }, auth);
    const classroomRes = await invokeRequest('GET', `/api/enrollments/classroom/${COURSE_ID.toString()}`, null, auth);
    check(
        'R1: Classroom auto-resume selects last incomplete lesson (les_2) even when reviewing les_1',
        cursorBack.status === 200 &&
            classroomRes.status === 200 &&
            classroomRes.body?.data?.progress?.resumeLessonId === 'les_2',
        `resumeLessonId=${classroomRes.body?.data?.progress?.resumeLessonId}`
    );

    // R2: Student dashboard enrolled courses include resumeLessonId
    const dashRes = await invokeRequest('GET', '/api/enrollments/my-courses', null, auth);
    const dashProg = dashRes.body?.data?.enrollments?.[0]?.progress;
    check(
        'R2: Student dashboard /my-courses includes resumeLessonId & live percentage',
        dashRes.status === 200 &&
            dashProg?.resumeLessonId === 'les_2' &&
            dashProg?.percentage === 33,
        `resumeLessonId=${dashProg?.resumeLessonId} | pct=${dashProg?.percentage}%`
    );

    // R3: Attempting to sync cursor to locked future lesson (les_3 before les_2) blocked with 403
    const lockedSync = await invokeRequest(
        'PATCH',
        '/api/progress/current-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_3' },
        auth
    );
    check(
        'R3: Locked future lesson cursor sync rejected (403)',
        lockedSync.status === 403,
        `Status: ${lockedSync.status}`
    );

    // R4: Unlock Lesson 2 and confirm PATCH /api/progress/current-lesson switches cursor cleanly
    const complete2 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_2' },
        auth
    );
    const syncLes3 = await invokeRequest(
        'PATCH',
        '/api/progress/current-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_3' },
        auth
    );
    check(
        'R4: Advancing sequentially allows syncing current-lesson to les_3',
        complete2.status === 200 &&
            syncLes3.status === 200 &&
            syncLes3.body?.data?.currentLessonId === 'les_3' &&
            syncLes3.body?.data?.resumeLessonId === 'les_3',
        `currentLessonId=${syncLes3.body?.data?.currentLessonId}`
    );

    // R5: Latency benchmark across 10 progress sync calls (< 150ms target SLA)
    const latencies = [];
    for (let i = 0; i < 10; i += 1) {
        const res = await invokeRequest(
            'POST',
            '/api/progress/complete-lesson',
            { courseId: COURSE_ID.toString(), lessonId: i % 2 === 0 ? 'les_1' : 'les_2' },
            auth
        );
        latencies.push(res.latencyMs);
    }
    const maxLat = Math.max(...latencies);
    const avgLat = Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100;
    check(
        'R5: Progress update endpoint latency benchmark (< 150ms SLA)',
        maxLat < 150 && avgLat < 150,
        `Avg: ${avgLat}ms | Max: ${maxLat}ms`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay15Tests().catch((err) => {
    console.error('Fatal Day 15 suite error:', err);
    process.exit(1);
});
