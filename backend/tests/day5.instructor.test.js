/**
 * Axlero LMS - Day 5 Instructor Portal & Publish Toggle Test Suite
 * Verifies GET /api/courses/instructor/my-courses (with stats) and PUT /api/courses/:id/publish.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day5_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000001');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const OTHER_INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000009');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000003');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const otherInstructorToken = jwt.sign({ id: OTHER_INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

// Mock DB lookups for offline sandbox verification
User.findById = (id) => {
    const idStr = id.toString();
    if (idStr === STUDENT_ID.toString()) {
        return { _id: STUDENT_ID, name: 'Student', role: 'student', isActive: true };
    }
    if (idStr === INSTRUCTOR_ID.toString()) {
        return { _id: INSTRUCTOR_ID, name: 'Elena', role: 'instructor', isActive: true };
    }
    if (idStr === OTHER_INSTRUCTOR_ID.toString()) {
        return { _id: OTHER_INSTRUCTOR_ID, name: 'Other', role: 'instructor', isActive: true };
    }
    return null;
};

let coursePublishedState = false;

Course.find = () => ({
    select: () => ({
        sort: () => ({
            lean: async () => [
                {
                    _id: COURSE_ID,
                    title: 'Product Strategy & Growth',
                    slug: 'product-strategy-growth',
                    category: 'Business',
                    level: 'Intermediate',
                    price: 49,
                    isPublished: coursePublishedState,
                    chapters: [{ chapterId: 'c1', lessons: [{ lessonId: 'l1' }, { lessonId: 'l2' }] }]
                }
            ]
        })
    })
});

Enrollment.aggregate = async () => [{ _id: COURSE_ID, studentCount: 5 }];

Course.findById = (id) => ({
    select: async () =>
        id.toString() === COURSE_ID.toString()
            ? {
                  _id: COURSE_ID,
                  title: 'Product Strategy & Growth',
                  instructorId: INSTRUCTOR_ID,
                  isPublished: coursePublishedState,
                  chapters: [{ chapterId: 'c1', lessons: [{ lessonId: 'l1' }, { lessonId: 'l2' }] }]
              }
            : null
});

Course.findByIdAndUpdate = (id, update) => ({
    select: () => ({
        lean: async () => {
            coursePublishedState = update.$set.isPublished;
            return {
                _id: id,
                title: 'Product Strategy & Growth',
                slug: 'product-strategy-growth',
                category: 'Business',
                level: 'Intermediate',
                price: 49,
                isPublished: coursePublishedState
            };
        }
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

async function runDay5Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 5 INSTRUCTOR PORTAL & PUBLISH SUITE          ');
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

    // D1: Student blocked from instructor dashboard endpoint
    const d1 = await invokeRequest('GET', '/api/courses/instructor/my-courses', null, {
        authorization: `Bearer ${studentToken}`
    });
    check('D1: RBAC Blocks Student (403)', d1.status === 403, `Status: ${d1.status}`);

    // D2: Instructor gets courses & aggregated stats (Total Courses, Active Students, Revenue)
    const d2 = await invokeRequest('GET', '/api/courses/instructor/my-courses', null, {
        authorization: `Bearer ${instructorToken}`
    });
    check(
        'D2: Instructor Courses & Stats',
        d2.status === 200 &&
            d2.body?.data?.stats?.totalCourses === 1 &&
            d2.body?.data?.stats?.activeStudents === 5 &&
            d2.body?.data?.stats?.totalRevenue === 245,
        `Status: ${d2.status} | Students: ${d2.body?.data?.stats?.activeStudents} | Revenue: $${d2.body?.data?.stats?.totalRevenue} | Latency: ${d2.latencyMs}ms`
    );

    // D3: Invalid course ID rejected on publish toggle
    const d3 = await invokeRequest('PUT', '/api/courses/bad-id/publish', null, {
        authorization: `Bearer ${instructorToken}`
    });
    check('D3: Invalid Course ID Guard (400)', d3.status === 400, `Status: ${d3.status}`);

    // D4: Non-owner instructor blocked from publishing someone else's course
    const d4 = await invokeRequest('PUT', `/api/courses/${COURSE_ID}/publish`, null, {
        authorization: `Bearer ${otherInstructorToken}`
    });
    check('D4: Ownership Guard (403)', d4.status === 403, `Status: ${d4.status} | Msg: "${d4.body?.message}"`);

    // D5: Owner instructor toggles Draft -> Published
    const d5 = await invokeRequest('PUT', `/api/courses/${COURSE_ID}/publish`, null, {
        authorization: `Bearer ${instructorToken}`
    });
    check(
        'D5: Toggle Draft -> Published',
        d5.status === 200 && d5.body?.data?.course?.isPublished === true,
        `Status: ${d5.status} | isPublished: ${d5.body?.data?.course?.isPublished}`
    );

    // D6: Owner instructor toggles Published -> Draft
    const d6 = await invokeRequest('PUT', `/api/courses/${COURSE_ID}/publish`, null, {
        authorization: `Bearer ${instructorToken}`
    });
    check(
        'D6: Toggle Published -> Draft',
        d6.status === 200 && d6.body?.data?.course?.isPublished === false,
        `Status: ${d6.status} | isPublished: ${d6.body?.data?.course?.isPublished}`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay5Tests();
