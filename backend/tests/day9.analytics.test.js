/**
 * Axlero LMS - Day 9 Instructor Analytics Aggregation Test Suite
 * Verifies GET /api/analytics/instructor/courses RBAC, aggregation, distribution, and dynamic updates.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day9_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000001');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const COURSE_1_ID = new mongoose.Types.ObjectId('674500000000000000000031');
const COURSE_2_ID = new mongoose.Types.ObjectId('674500000000000000000032');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

User.findById = (id) => {
    const idStr = id.toString();
    if (idStr === STUDENT_ID.toString()) {
        return { _id: STUDENT_ID, name: 'Student', role: 'student', isActive: true };
    }
    if (idStr === INSTRUCTOR_ID.toString()) {
        return { _id: INSTRUCTOR_ID, name: 'Elena', role: 'instructor', isActive: true };
    }
    return null;
};

let mockCourses = [];
let mockEnrollAgg = [];

Course.find = () => ({
    select: () => ({
        sort: () => ({
            lean: async () => mockCourses
        })
    })
});

Enrollment.aggregate = async () => mockEnrollAgg;

Progress.find = () => ({
    select: () => ({
        lean: async () => []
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

async function runDay9Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 9 INSTRUCTOR ANALYTICS TEST SUITE            ');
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

    // N1: Unauthenticated blocked (401)
    const n1 = await invokeRequest('GET', '/api/analytics/instructor/courses');
    check('N1: Auth Guard (401)', n1.status === 401, `Status: ${n1.status}`);

    // N2: Student blocked (403)
    const n2 = await invokeRequest('GET', '/api/analytics/instructor/courses', null, {
        authorization: `Bearer ${studentToken}`
    });
    check('N2: RBAC Blocks Student (403)', n2.status === 403, `Status: ${n2.status}`);

    // N3: Empty portfolio returns clean zero overview
    mockCourses = [];
    mockEnrollAgg = [];
    const n3 = await invokeRequest('GET', '/api/analytics/instructor/courses', null, {
        authorization: `Bearer ${instructorToken}`
    });
    check(
        'N3: Empty Portfolio Overview (200)',
        n3.status === 200 &&
            n3.body?.data?.overview?.totalCourses === 0 &&
            n3.body?.data?.completionDistribution?.length === 4,
        `Status: ${n3.status} | Total Courses: ${n3.body?.data?.overview?.totalCourses}`
    );

    // N4: Courses + Multi-status Enrollments Aggregation
    mockCourses = [
        {
            _id: COURSE_1_ID,
            title: 'Product Strategy & Growth',
            slug: 'product-strategy',
            category: 'Business',
            level: 'Intermediate',
            price: 50,
            isPublished: true,
            chapters: [
                {
                    chapterId: 'ch1',
                    title: 'Foundations',
                    order: 1,
                    lessons: [
                        { lessonId: 'l1', title: 'Growth Loops', order: 1, contentType: 'video', durationMinutes: 12 },
                        { lessonId: 'l2', title: 'Metrics Quiz', order: 2, contentType: 'quiz', durationMinutes: 8 }
                    ]
                }
            ]
        },
        {
            _id: COURSE_2_ID,
            title: 'Design Systems',
            slug: 'design-systems',
            category: 'Design',
            level: 'Advanced',
            price: 100,
            isPublished: false,
            chapters: []
        }
    ];

    mockEnrollAgg = [
        { _id: { courseId: COURSE_1_ID, status: 'active' }, count: 3 },
        { _id: { courseId: COURSE_1_ID, status: 'completed' }, count: 2 },
        { _id: { courseId: COURSE_2_ID, status: 'active' }, count: 1 }
    ];

    const n4 = await invokeRequest('GET', '/api/analytics/instructor/courses', null, {
        authorization: `Bearer ${instructorToken}`
    });
    const ov4 = n4.body?.data?.overview;
    const c1Analytics = n4.body?.data?.courses?.find((c) => c._id.toString() === COURSE_1_ID.toString());

    check(
        'N4: Aggregated Enrollments, Revenue & Lesson Breakdown',
        n4.status === 200 &&
            ov4?.totalEnrollments === 6 &&
            ov4?.activeLearners === 4 &&
            ov4?.completedLearners === 2 &&
            ov4?.totalRevenue === 350 &&
            c1Analytics?.lessonBreakdown?.length === 2 &&
            c1Analytics?.lessonBreakdown?.[0]?.completions === 2,
        `Status: ${n4.status} | Enrollments: ${ov4?.totalEnrollments} | Revenue: $${ov4?.totalRevenue} | Latency: ${n4.latencyMs}ms`
    );

    // N5: Dynamic reflection when a new enrollment arrives
    mockEnrollAgg = [
        { _id: { courseId: COURSE_1_ID, status: 'active' }, count: 4 }, // +1 new active enrollment
        { _id: { courseId: COURSE_1_ID, status: 'completed' }, count: 2 },
        { _id: { courseId: COURSE_2_ID, status: 'active' }, count: 1 }
    ];

    const n5 = await invokeRequest('GET', '/api/analytics/instructor/courses', null, {
        authorization: `Bearer ${instructorToken}`
    });
    const ov5 = n5.body?.data?.overview;
    check(
        'N5: Dynamic Analytics Reflection on New Enrollment',
        n5.status === 200 && ov5?.totalEnrollments === 7 && ov5?.totalRevenue === 400,
        `Status: ${n5.status} | Updated Enrollments: ${ov5?.totalEnrollments} | Updated Revenue: $${ov5?.totalRevenue}`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay9Tests();
