/**
 * Axlero LMS - Day 11 Student Dashboard & Classroom Shell Test Suite
 * Verifies enriched GET /api/enrollments/my-courses and GET /api/enrollments/classroom/:courseId.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day11_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000001');
const UNENROLLED_STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000008');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000060');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const unenrolledToken = jwt.sign({ id: UNENROLLED_STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

User.findById = (id) => {
    const idStr = id.toString();
    if (idStr === STUDENT_ID.toString()) {
        return { _id: STUDENT_ID, name: 'Alex Student', role: 'student', isActive: true };
    }
    if (idStr === UNENROLLED_STUDENT_ID.toString()) {
        return { _id: UNENROLLED_STUDENT_ID, name: 'Guest Student', role: 'student', isActive: true };
    }
    return null;
};

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Design Thinking Essentials',
    slug: 'design-thinking-essentials',
    subtitle: 'Solve human-centered problems',
    category: 'Design & Creative',
    level: 'Beginner',
    price: 49,
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_1',
            title: 'Empathy & Discovery',
            order: 1,
            summary: 'Understand user pain points',
            lessons: [
                {
                    lessonId: 'les_1',
                    title: 'Introduction to Design Thinking',
                    order: 1,
                    contentType: 'video',
                    videoUrl: 'https://secret-bucket.example.com/private-video.mp4',
                    textContent: 'Secret transcript',
                    durationMinutes: 12,
                    isFreePreview: true
                },
                {
                    lessonId: 'les_2',
                    title: 'User Interview Playbook',
                    order: 2,
                    contentType: 'article',
                    videoUrl: '',
                    textContent: 'Protected article body',
                    durationMinutes: 18,
                    isFreePreview: false
                }
            ]
        }
    ]
};

Course.findById = (id) => ({
    select: () => ({
        lean: async () => (id.toString() === COURSE_ID.toString() ? sampleCourse : null)
    })
});

Enrollment.find = () => ({
    populate: () => ({
        sort: () => ({
            lean: async () => [
                {
                    _id: new mongoose.Types.ObjectId(),
                    studentId: STUDENT_ID,
                    courseId: sampleCourse,
                    status: 'active',
                    enrolledAt: new Date(),
                    lastAccessedAt: new Date()
                }
            ]
        })
    })
});

Enrollment.findOneAndUpdate = (query) => ({
    select: () => ({
        lean: async () =>
            query.studentId.toString() === STUDENT_ID.toString() &&
            query.courseId.toString() === COURSE_ID.toString()
                ? {
                      status: 'active',
                      enrolledAt: new Date(),
                      lastAccessedAt: new Date()
                  }
                : null
    })
});

Progress.find = () => ({
    select: () => ({
        lean: async () => []
    })
});

Progress.findOne = () => ({
    select: () => ({
        lean: async () => null
    })
});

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

async function runDay11Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 11 STUDENT DASHBOARD & CLASSROOM SUITE       ');
    console.log('=================================================================\n');

    let total = 0;
    let passed = 0;

    const check = (name, cond, detail) => {
        total++;
        if (cond) {
            passed++;
            console.log(`  PASS: [${name}] ${detail}`);
        } else {
            console.error(`  FAIL: [${name}] ${detail}`);
        }
    };

    // S1: Enriched My Courses returns lesson count, duration, and progress
    const s1 = await invokeRequest('GET', '/api/enrollments/my-courses', null, {
        authorization: `Bearer ${studentToken}`
    });
    const firstCourse = s1.body?.data?.enrollments?.[0]?.courseId;
    const firstProg = s1.body?.data?.enrollments?.[0]?.progress;
    check(
        'S1: Enriched Student Dashboard Courses (200)',
        s1.status === 200 &&
            firstCourse?.lessonCount === 2 &&
            firstCourse?.totalDurationMinutes === 30 &&
            firstProg?.percentage === 0,
        `Status: ${s1.status} | Lessons: ${firstCourse?.lessonCount} | Duration: ${firstCourse?.totalDurationMinutes}m | Latency: ${s1.latencyMs}ms`
    );

    // S2: Classroom route rejects unauthenticated access (401)
    const s2 = await invokeRequest('GET', `/api/enrollments/classroom/${COURSE_ID}`);
    check('S2: Classroom Auth Guard (401)', s2.status === 401, `Status: ${s2.status}`);

    // S3: Classroom route blocks non-enrolled student (403)
    const s3 = await invokeRequest('GET', `/api/enrollments/classroom/${COURSE_ID}`, null, {
        authorization: `Bearer ${unenrolledToken}`
    });
    check(
        'S3: Classroom Enrollment Guard (403)',
        s3.status === 403,
        `Status: ${s3.status} | Msg: "${s3.body?.message}"`
    );

    // S4: Classroom loads for enrolled student & strips raw video/text assets from syllabus
    const s4 = await invokeRequest('GET', `/api/enrollments/classroom/${COURSE_ID}`, null, {
        authorization: `Bearer ${studentToken}`
    });
    const lesson1 = s4.body?.data?.course?.chapters?.[0]?.lessons?.[0];
    check(
        'S4: Classroom Syllabus & Asset Sanitization (200)',
        s4.status === 200 &&
            s4.body?.data?.course?.chapters?.length === 1 &&
            lesson1?.lessonId === 'les_1' &&
            lesson1?.videoUrl === undefined &&
            lesson1?.textContent === undefined,
        `Status: ${s4.status} | Chapters: ${s4.body?.data?.course?.chapters?.length} | Assets Redacted: ${lesson1?.videoUrl === undefined}`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay11Tests();
