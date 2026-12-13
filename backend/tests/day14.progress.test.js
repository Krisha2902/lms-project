/**
 * Axlero LMS - Day 14 Linear Progression State Machine & ProgressService Suite
 * Verifies:
 * 1. Auth & Enrollment guards on POST /api/progress/complete-lesson
 * 2. Strict prerequisite enforcement (skipping prior lessons triggers 400 validation error)
 * 3. Sequential completion with atomic $addToSet deduplication & percentage recalculation
 * 4. 100% completion syncs Progress.isCompleted & Enrollment.status = 'completed'
 * 5. GET /api/progress/:courseId retrieval (< 200ms SLA)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day14_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000201');
const OUTSIDER_ID = new mongoose.Types.ObjectId('674500000000000000000202');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000203');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000260');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const outsiderToken = jwt.sign({ id: OUTSIDER_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Linear State Machines in Node',
    slug: 'linear-state-machines-node',
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_p_1',
            title: 'Foundations',
            order: 1,
            lessons: [
                { lessonId: 'les_1', title: 'Intro to State Machines', contentType: 'video', order: 1 },
                { lessonId: 'les_2', title: 'Atomic Updates in Mongo', contentType: 'article', order: 2 }
            ]
        },
        {
            chapterId: 'ch_p_2',
            title: 'Mastery',
            order: 2,
            lessons: [
                { lessonId: 'les_3', title: 'Course Capstone', contentType: 'quiz', order: 1 }
            ]
        }
    ]
};

// In-memory store simulating Mongoose documents
const progressStore = new Map();
const enrollmentState = {
    _id: new mongoose.Types.ObjectId(),
    studentId: STUDENT_ID,
    courseId: COURSE_ID,
    status: 'active',
    lastAccessedAt: new Date()
};

User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_ID.toString()) {
        user = { _id: STUDENT_ID, name: 'Linear Student', role: 'student', isActive: true };
    } else if (idStr === OUTSIDER_ID.toString()) {
        user = { _id: OUTSIDER_ID, name: 'Outsider Student', role: 'student', isActive: true };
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
    const match = id.toString() === COURSE_ID.toString() ? sampleCourse : null;
    return {
        select() {
            return this;
        },
        lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null)
    };
};

Enrollment.findOne = (query) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
            ? { ...enrollmentState }
            : null;
    return {
        lean: async () => found
    };
};

Enrollment.findOneAndUpdate = async (query, update) => {
    if (
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
    ) {
        if (query.status && enrollmentState.status !== query.status) {
            return null;
        }
        if (update?.$set) {
            Object.assign(enrollmentState, update.$set);
        }
        return { ...enrollmentState };
    }
    return null;
};

Progress.findOne = (query) => {
    const key = `${query.studentId}:${query.courseId}`;
    const doc = progressStore.get(key) || null;
    const result = doc ? JSON.parse(JSON.stringify(doc)) : null;
    return {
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
            completedLessons: update.$setOnInsert?.completedLessons || [],
            percentage: update.$setOnInsert?.percentage || 0,
            isCompleted: Boolean(update.$setOnInsert?.isCompleted)
        };
        progressStore.set(key, existing);
        return JSON.parse(JSON.stringify(existing));
    }

    // Handle 'completedLessons.lessonId': { $ne: lessonId } atomic guard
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
                resolve({ status: statusCode, body: data, latencyMs: Math.round(performance.now() - start) });
            },
            send(data) {
                resolve({ status: statusCode, body: data, latencyMs: Math.round(performance.now() - start) });
            },
            end() {
                resolve({ status: statusCode, body: null, latencyMs: Math.round(performance.now() - start) });
            }
        };

        app.handle(req, res);
    });
}

async function runDay14Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 14 LINEAR PROGRESSION & PROGRESSSERVICE      ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    // P1: Unauthenticated request rejected (401)
    const p1 = await invokeRequest('POST', '/api/progress/complete-lesson', {
        courseId: COURSE_ID.toString(),
        lessonId: 'les_1'
    });
    check('P1: Auth Guard blocks unauthenticated progress update (401)', p1.status === 401, `Status: ${p1.status}`);

    // P2: Non-enrolled student blocked (403)
    const p2 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_1' },
        { authorization: `Bearer ${outsiderToken}` }
    );
    check(
        'P2: Non-enrolled student blocked (403)',
        p2.status === 403,
        `Status: ${p2.status}`
    );

    // P3: Skipping prerequisite lessons blocked with 400 validation error
    const p3 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_2' },
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P3: Prerequisite enforcement rejects skipping Lesson 1 (400)',
        p3.status === 400 && p3.body?.message?.includes('Prerequisite incomplete'),
        `Status: ${p3.status} | Msg: "${p3.body?.message}"`
    );

    // P4: Complete Lesson 1 -> 33%
    const p4 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_1' },
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P4: Complete Lesson 1 -> percentage 33%, nextLessonId=les_2',
        p4.status === 200 &&
            p4.body?.data?.progress?.percentage === 33 &&
            p4.body?.data?.progress?.completedCount === 1 &&
            p4.body?.data?.nextLessonId === 'les_2',
        `Pct: ${p4.body?.data?.progress?.percentage}% | Latency: ${p4.latencyMs}ms`
    );

    // P5: Re-completing Lesson 1 prevented by atomic $addToSet deduplication
    const p5 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_1' },
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P5: Duplicate completion is idempotent (no duplicate count)',
        p5.status === 200 &&
            p5.body?.data?.alreadyCompleted === true &&
            p5.body?.data?.progress?.completedCount === 1 &&
            p5.body?.data?.progress?.percentage === 33,
        `CompletedCount: ${p5.body?.data?.progress?.completedCount}`
    );

    // P6: Skipping Lesson 2 to complete Lesson 3 still blocked (400)
    const p6 = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_3' },
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P6: Skipping Lesson 2 to complete Lesson 3 rejected (400)',
        p6.status === 400 && p6.body?.message?.includes('Atomic Updates in Mongo'),
        `Status: ${p6.status}`
    );

    // P7: Complete Lesson 2 (67%) then Lesson 3 (100% + completed sync)
    const p7a = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_2' },
        { authorization: `Bearer ${studentToken}` }
    );
    const p7b = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_3' },
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P7: Sequential completion reaches 100% & marks Enrollment completed',
        p7a.status === 200 &&
            p7a.body?.data?.progress?.percentage === 67 &&
            p7b.status === 200 &&
            p7b.body?.data?.progress?.percentage === 100 &&
            p7b.body?.data?.progress?.isCompleted === true &&
            enrollmentState.status === 'completed',
        `Step2: ${p7a.body?.data?.progress?.percentage}% | Step3: ${p7b.body?.data?.progress?.percentage}% | Enrollment: ${enrollmentState.status}`
    );

    // P8: GET /api/progress/:courseId retrieves persistent progress (< 200ms SLA)
    const p8 = await invokeRequest(
        'GET',
        `/api/progress/${COURSE_ID.toString()}`,
        null,
        { authorization: `Bearer ${studentToken}` }
    );
    check(
        'P8: GET /api/progress/:courseId returns accurate state (< 200ms)',
        p8.status === 200 &&
            p8.body?.data?.progress?.percentage === 100 &&
            p8.body?.data?.progress?.completedLessonIds?.length === 3 &&
            p8.latencyMs < 200,
        `Status: ${p8.status} | Completed: ${p8.body?.data?.progress?.completedLessonIds?.length}/3 | Latency: ${p8.latencyMs}ms`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay14Tests().catch((err) => {
    console.error('Fatal Day 14 suite error:', err);
    process.exit(1);
});
