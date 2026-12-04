/**
 * Axlero LMS - Phase 1 Integration Test & Latency Benchmark Suite
 * Verifies Auth, RBAC, Course, Enrollment API contracts, Access Gate, and < 200ms SLA.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_phase1_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000001');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000003');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

// In-memory mock stubs for offline sandbox verification
User.findOne = ({ email }) => {
    const mockUser =
        email === 'student@luma.dev'
            ? {
                  _id: STUDENT_ID,
                  name: 'Test Student',
                  email: 'student@luma.dev',
                  role: 'student',
                  isActive: true,
                  comparePassword: async (pw) => pw === 'secret123'
              }
            : null;
    return {
        select: async () => mockUser
    };
};

User.findById = (id) => {
    const idStr = id.toString();
    const userObj =
        idStr === STUDENT_ID.toString()
            ? { _id: STUDENT_ID, name: 'Test Student', email: 'student@luma.dev', role: 'student', isActive: true }
            : idStr === INSTRUCTOR_ID.toString()
            ? { _id: INSTRUCTOR_ID, name: 'Test Instructor', email: 'instructor@luma.dev', role: 'instructor', isActive: true }
            : null;

    return {
        select: () => ({
            lean: async () => userObj
        }),
        then: (resolve) => resolve(userObj)
    };
};

Enrollment.findOne = () => ({
    select: () => ({
        lean: async () => null
    }),
    lean: async () => null
});

Course.findById = (id) => ({
    select: () => ({
        lean: async () => ({
            _id: id,
            title: 'Modern Frontend Foundations',
            instructorId: INSTRUCTOR_ID,
            chapters: [
                {
                    chapterId: 'ch_1',
                    title: 'Basics',
                    lessons: [
                        { lessonId: 'les_free', isFreePreview: true, title: 'Intro' },
                        { lessonId: 'les_locked', isFreePreview: false, title: 'Deep Dive' }
                    ]
                }
            ]
        })
    })
});

function invokeRequest(method, url, body = null, headers = {}) {
    return new Promise((resolve) => {
        const start = performance.now();
        const req = new http.IncomingMessage();
        req.method = method;
        req.url = url;
        req.headers = { 'content-type': 'application/json', ...headers };

        if (body) {
            req.body = body;
        }

        let statusCode = 200;
        let responseData = null;

        const res = {
            setHeader() {},
            getHeader() {},
            status(code) {
                statusCode = code;
                return this;
            },
            json(data) {
                responseData = data;
                const duration = Math.round(performance.now() - start);
                resolve({ status: statusCode, body: responseData, latencyMs: duration });
            },
            send(data) {
                responseData = data;
                const duration = Math.round(performance.now() - start);
                resolve({ status: statusCode, body: responseData, latencyMs: duration });
            },
            end() {
                const duration = Math.round(performance.now() - start);
                resolve({ status: statusCode, body: responseData, latencyMs: duration });
            }
        };

        app.handle(req, res);
    });
}

async function runIntegrationSuite() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - PHASE 1 AUTOMATED INTEGRATION & LATENCY SUITE   ');
    console.log('=================================================================\n');

    let totalTests = 0;
    let passedTests = 0;

    const assertTest = (testName, condition, details = '') => {
        totalTests++;
        if (condition) {
            passedTests++;
            console.log(`  PASS: [${testName}] ${details}`);
        } else {
            console.error(`  FAIL: [${testName}] ${details}`);
        }
    };

    // T1: Health Check
    const t1 = await invokeRequest('GET', '/');
    assertTest(
        'T1: Health Check',
        t1.status === 200 && t1.body?.success === true,
        `Status: ${t1.status} | Latency: ${t1.latencyMs}ms`
    );

    // T2: Auth Register Validation (missing fields)
    const t2 = await invokeRequest('POST', '/api/auth/register', {});
    assertTest(
        'T2: Auth Register Validation',
        t2.status === 400 && t2.body?.success === false,
        `Status: ${t2.status} | Msg: "${t2.body?.message}"`
    );

    // T3: Auth Login Success & JWT Generation
    const t3 = await invokeRequest('POST', '/api/auth/login', {
        email: 'student@luma.dev',
        password: 'secret123'
    });
    assertTest(
        'T3: Auth Login & JWT Token',
        t3.status === 200 && Boolean(t3.body?.data?.token),
        `Status: ${t3.status} | Role: ${t3.body?.data?.user?.role}`
    );

    // T4: Protected /api/auth/me with valid Bearer Token
    const t4 = await invokeRequest('GET', '/api/auth/me', null, {
        authorization: `Bearer ${studentToken}`
    });
    assertTest(
        'T4: Auth GetMe Profile',
        t4.status === 200 && t4.body?.data?.user?.email === 'student@luma.dev',
        `Status: ${t4.status} | User: ${t4.body?.data?.user?.email}`
    );

    // T5: RBAC Protection (Student blocked from creating courses)
    const t5 = await invokeRequest(
        'POST',
        '/api/courses',
        { title: 'Unauthorized Course', description: 'Test', category: 'Tech' },
        { authorization: `Bearer ${studentToken}` }
    );
    assertTest(
        'T5: RBAC Guard (Student blocked 403)',
        t5.status === 403,
        `Status: ${t5.status} | Msg: "${t5.body?.message}"`
    );

    // T6: Course Creation Validation (Instructor allowed through RBAC, caught on missing fields)
    const t6 = await invokeRequest(
        'POST',
        '/api/courses',
        {},
        { authorization: `Bearer ${instructorToken}` }
    );
    assertTest(
        'T6: Instructor RBAC Pass + Validation',
        t6.status === 400,
        `Status: ${t6.status} | Msg: "${t6.body?.message}"`
    );

    // T7: Enrollment Route Protected (No token -> 401)
    const t7 = await invokeRequest('GET', '/api/enrollments/my-courses');
    assertTest(
        'T7: Enrollment Route Protected (401)',
        t7.status === 401,
        `Status: ${t7.status} | Msg: "${t7.body?.message}"`
    );

    // T8: Check Enrollment Status with Token
    const t8 = await invokeRequest('GET', `/api/enrollments/check/${COURSE_ID}`, null, {
        authorization: `Bearer ${studentToken}`
    });
    assertTest(
        'T8: Enrollment Status Check',
        t8.status === 200 && t8.body?.data?.isEnrolled === false,
        `Status: ${t8.status} | IsEnrolled: ${t8.body?.data?.isEnrolled}`
    );

    // T9: Locked Lesson Blocked Without Token (401)
    const t9 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked/content`
    );
    assertTest(
        'T9: Locked Lesson Auth Gate (401)',
        t9.status === 401,
        `Status: ${t9.status} | Msg: "${t9.body?.message}"`
    );

    // T10: Locked Lesson Blocked For Non-Enrolled Student (403)
    const t10 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked/content`,
        null,
        { authorization: `Bearer ${studentToken}` }
    );
    assertTest(
        'T10: Locked Lesson Enrollment Gate (403)',
        t10.status === 403,
        `Status: ${t10.status} | Msg: "${t10.body?.message}"`
    );

    // T11: Free Preview Allowed Without Login
    const t11 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_free/content`
    );
    assertTest(
        'T11: Free Preview Access (200)',
        t11.status === 200 && t11.body?.data?.accessGrantedVia === 'free_preview',
        `Status: ${t11.status} | Access: "${t11.body?.data?.accessGrantedVia}"`
    );

    // T12: SLA Latency Benchmark
    const latencies = [
        t1.latencyMs, t2.latencyMs, t3.latencyMs, t4.latencyMs,
        t5.latencyMs, t6.latencyMs, t7.latencyMs, t8.latencyMs,
        t9.latencyMs, t10.latencyMs, t11.latencyMs
    ];
    const avgLatency = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    const maxLatency = Math.max(...latencies);

    assertTest(
        'T12: SLA Benchmark (< 200ms Target)',
        maxLatency < 200,
        `Avg Latency: ${avgLatency}ms | Max Latency: ${maxLatency}ms`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passedTests}/${totalTests} Tests Passed`);
    console.log('=================================================================\n');

    if (passedTests !== totalTests) {
        process.exit(1);
    }
}

runIntegrationSuite();
