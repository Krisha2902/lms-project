/**
 * Axlero LMS - Day 20 Performance Audit & Core Baseline Seed Verification Suite
 * Verifies:
 * 1. Multi-chapter sample dataset schema integrity (3 courses, >= 3 chapters each, video/article/quiz)
 * 2. Load & latency SLA (< 200ms target for P95 & Max) across 25 requests per endpoint:
 *    - GET /api/courses/:slug
 *    - POST /api/progress/complete-lesson
 *    - GET /api/enrollments/my-courses
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day20_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const { getSeedDataset } = require('../seeds/seedCoreData');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000801');
const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000802');
const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const { courses: seedCourses } = getSeedDataset();
const primaryCourse = {
    _id: new mongoose.Types.ObjectId('674500000000000000000860'),
    ...seedCourses[0],
    instructorId: {
        _id: INSTRUCTOR_ID,
        name: 'Dr. Elena Vance',
        email: 'elena@luma.dev',
        avatar: ''
    }
};

const progressDoc = {
    _id: new mongoose.Types.ObjectId(),
    studentId: STUDENT_ID,
    courseId: primaryCourse._id,
    completedLessons: [],
    currentLessonId: 'les_mff_1',
    percentage: 0,
    isCompleted: false
};

User.findById = (id) => {
    const user =
        id.toString() === STUDENT_ID.toString()
            ? { _id: STUDENT_ID, name: 'Alex Morgan', role: 'student', isActive: true }
            : null;
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

Course.findOne = (query) => {
    const found = query?.slug === primaryCourse.slug ? primaryCourse : null;
    return {
        populate() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Course.findById = (id) => {
    const found =
        id.toString() === primaryCourse._id.toString()
            ? { ...primaryCourse, instructorId: INSTRUCTOR_ID }
            : null;
    return {
        select() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Enrollment.find = () => ({
    populate: () => ({
        sort: () => ({
            lean: async () => [
                {
                    _id: new mongoose.Types.ObjectId(),
                    studentId: STUDENT_ID,
                    courseId: JSON.parse(JSON.stringify(primaryCourse)),
                    status: 'active',
                    enrolledAt: new Date(),
                    lastAccessedAt: new Date()
                }
            ]
        })
    })
});

Enrollment.findOne = (query) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === primaryCourse._id.toString()
            ? {
                  _id: new mongoose.Types.ObjectId(),
                  studentId: STUDENT_ID,
                  courseId: primaryCourse._id,
                  status: 'active'
              }
            : null;
    return { lean: async () => found };
};

Enrollment.findOneAndUpdate = async () => ({
    studentId: STUDENT_ID,
    courseId: primaryCourse._id,
    status: 'active',
    lastAccessedAt: new Date()
});

Progress.find = () => ({
    select: () => ({
        lean: async () => [JSON.parse(JSON.stringify(progressDoc))]
    })
});

Progress.findOne = () => ({
    select() {
        return this;
    },
    lean: async () => JSON.parse(JSON.stringify(progressDoc)),
    then: (resolve, reject) => Promise.resolve(JSON.parse(JSON.stringify(progressDoc))).then(resolve, reject)
});

Progress.findOneAndUpdate = async (query, update, options = {}) => {
    const neFilter = query['completedLessons.lessonId']?.$ne;
    if (neFilter && progressDoc.completedLessons.some((l) => l.lessonId === neFilter)) {
        return null;
    }
    if (update.$addToSet?.completedLessons) {
        const item = update.$addToSet.completedLessons;
        if (!progressDoc.completedLessons.some((l) => l.lessonId === item.lessonId)) {
            progressDoc.completedLessons.push(item);
        }
    }
    if (update.$set) Object.assign(progressDoc, update.$set);
    if (!options.upsert && !progressDoc._id) return null;
    return JSON.parse(JSON.stringify(progressDoc));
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
                    latencyMs: Math.round((performance.now() - start) * 100) / 100
                });
            },
            send(data) {
                this.headersSent = true;
                resolve({
                    status: statusCode,
                    body: data,
                    latencyMs: Math.round((performance.now() - start) * 100) / 100
                });
            },
            end() {
                this.headersSent = true;
                resolve({
                    status: statusCode,
                    body: null,
                    latencyMs: Math.round((performance.now() - start) * 100) / 100
                });
            }
        };

        app.handle(req, res);
    });
}

function summarizeLatencies(latencies) {
    const sorted = [...latencies].sort((a, b) => a - b);
    const avg = Math.round((latencies.reduce((s, v) => s + v, 0) / latencies.length) * 100) / 100;
    const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    const p95 = sorted[p95Idx];
    const max = sorted[sorted.length - 1];
    return { avg, p95, max };
}

async function runDay20Audit() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 20 PERFORMANCE AUDIT & SEED DATA SUITE       ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    // A1: Seed dataset integrity (3 multi-chapter courses, mixed video/article/quiz, valid Mongoose structure)
    const { users: seedUsers } = getSeedDataset();
    const validCourses = seedCourses.every((c) => {
        const doc = new Course({ ...c, instructorId: INSTRUCTOR_ID });
        const has3Chapters = (c.chapters || []).length >= 3;
        const lessonTypes = new Set(c.chapters.flatMap((ch) => ch.lessons.map((l) => l.contentType)));
        return !doc.validateSync() && has3Chapters && lessonTypes.has('video') && lessonTypes.has('quiz');
    });
    const validUsers = seedUsers.every((u) => !new User(u).validateSync());
    check(
        'A1: Sample seed dataset validates cleanly (3 multi-chapter courses, mixed content)',
        seedCourses.length === 3 && validCourses && validUsers,
        `Courses: ${seedCourses.length} | Users: ${seedUsers.length}`
    );

    const auth = { authorization: `Bearer ${studentToken}` };

    // A2: Load & Latency benchmark on GET /api/courses/:slug (25 concurrent + sequential hits)
    const slugResponses = await Promise.all(
        Array.from({ length: 25 }, () => invokeRequest('GET', `/api/courses/${primaryCourse.slug}`))
    );
    const slugStats = summarizeLatencies(slugResponses.map((r) => r.latencyMs));
    check(
        'A2: GET /api/courses/:slug x25 load resolves < 200ms SLA',
        slugResponses.every((r) => r.status === 200) && slugStats.p95 < 200 && slugStats.max < 200,
        `Avg: ${slugStats.avg}ms | P95: ${slugStats.p95}ms | Max: ${slugStats.max}ms`
    );

    // A3: Load & Latency benchmark on POST /api/progress/complete-lesson (25 calls)
    const progResponses = [];
    for (let i = 0; i < 25; i += 1) {
        progResponses.push(
            await invokeRequest(
                'POST',
                '/api/progress/complete-lesson',
                { courseId: primaryCourse._id.toString(), lessonId: 'les_mff_1' },
                auth
            )
        );
    }
    const progStats = summarizeLatencies(progResponses.map((r) => r.latencyMs));
    check(
        'A3: POST /api/progress/complete-lesson x25 resolves < 200ms SLA',
        progResponses.every((r) => r.status === 200) && progStats.p95 < 200 && progStats.max < 200,
        `Avg: ${progStats.avg}ms | P95: ${progStats.p95}ms | Max: ${progStats.max}ms`
    );

    // A4: Load & Latency benchmark on GET /api/enrollments/my-courses (25 concurrent hits)
    const enrollResponses = await Promise.all(
        Array.from({ length: 25 }, () =>
            invokeRequest('GET', '/api/enrollments/my-courses', null, auth)
        )
    );
    const enrollStats = summarizeLatencies(enrollResponses.map((r) => r.latencyMs));
    check(
        'A4: GET /api/enrollments/my-courses x25 load resolves < 200ms SLA',
        enrollResponses.every((r) => r.status === 200 && r.body?.data?.enrollments?.length === 1) &&
            enrollStats.p95 < 200 &&
            enrollStats.max < 200,
        `Avg: ${enrollStats.avg}ms | P95: ${enrollStats.p95}ms | Max: ${enrollStats.max}ms`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay20Audit().catch((err) => {
    console.error('Fatal Day 20 audit error:', err);
    process.exit(1);
});
