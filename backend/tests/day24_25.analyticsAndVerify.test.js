/**
 * Axlero LMS - Day 24 & Day 25 Combined Verification Suite
 * Verifies:
 * - Day 24: Chapter Drop-off Funnel + Time-Spent Telemetry, Quiz Difficulty Index (>50% fail flag),
 *   ML Dropout Risk Predictor (High vs Low risk), & Live Instructor Nudge endpoint
 * - Day 25: Public Certificate Verification API (unauthenticated 200 & forged 404)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day24_25_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const Certificate = require('../models/Certificate');
const Notification = require('../models/Notification');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000001201');
const AT_RISK_STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001202');
const STEADY_STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001203');
const GRAD_STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001204');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000001260');

const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Applied ML & Scalable Systems',
    slug: 'applied-ml-scalable-systems',
    category: 'Development',
    level: 'Intermediate',
    price: 99,
    isPublished: true,
    instructorId: INSTRUCTOR_ID,
    chapters: [
        {
            chapterId: 'ch_1',
            title: 'Foundations',
            order: 1,
            lessons: [
                { lessonId: 'les_1', title: 'Intro Video', contentType: 'video', durationMinutes: 15, order: 1 }
            ]
        },
        {
            chapterId: 'ch_2',
            title: 'Hard Assessment Module',
            order: 2,
            lessons: [
                {
                    lessonId: 'les_2',
                    title: 'Midterm Quiz',
                    contentType: 'quiz',
                    durationMinutes: 20,
                    order: 1,
                    quiz: {
                        passingScorePercentage: 80,
                        maxAttemptsAllowed: 3,
                        questions: [
                            { questionId: 'q_easy', questionText: 'Basic concept?', options: ['A', 'B'], correctOptionIndex: 0 },
                            { questionId: 'q_hard', questionText: 'Complex distributed consensus edge case?', options: ['A', 'B'], correctOptionIndex: 1 }
                        ]
                    }
                }
            ]
        }
    ]
};

const notificationStore = [];
const validCert = {
    _id: new mongoose.Types.ObjectId(),
    certificateId: 'LUMA-99AA11-BB22CC',
    verificationHash: 'ABCDEF1234567890ABCDEF1234567890',
    studentId: GRAD_STUDENT_ID,
    courseId: COURSE_ID,
    studentName: 'Maya Kim',
    courseTitle: sampleCourse.title,
    instructorName: 'Dr. Elena Vance',
    completionDate: new Date('2026-12-20T10:00:00Z')
};

User.findById = (id) => {
    const user =
        id.toString() === INSTRUCTOR_ID.toString()
            ? { _id: INSTRUCTOR_ID, name: 'Dr. Elena Vance', role: 'instructor', isActive: true }
            : null;
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

Course.find = () => ({
    select() {
        return this;
    },
    sort() {
        return {
            lean: async () => [JSON.parse(JSON.stringify(sampleCourse))]
        };
    }
});

Course.findById = (id) => {
    const found = id.toString() === COURSE_ID.toString() ? sampleCourse : null;
    return {
        select() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Enrollment.aggregate = async () => [
    { _id: { courseId: COURSE_ID, status: 'active' }, count: 2 },
    { _id: { courseId: COURSE_ID, status: 'completed' }, count: 1 }
];

const now = Date.now();
Enrollment.find = () => ({
    populate() {
        return this;
    },
    select() {
        return this;
    },
    lean: async () => [
        {
            studentId: { _id: AT_RISK_STUDENT_ID, name: 'Risky Sam', email: 'sam@luma.dev' },
            courseId: COURSE_ID,
            status: 'active',
            enrolledAt: new Date(now - 20 * 86400000),
            lastAccessedAt: new Date(now - 14 * 86400000) // Inactive 14 days
        },
        {
            studentId: { _id: STEADY_STUDENT_ID, name: 'Steady Priya', email: 'priya@luma.dev' },
            courseId: COURSE_ID,
            status: 'active',
            enrolledAt: new Date(now - 5 * 86400000),
            lastAccessedAt: new Date(now - 1 * 86400000) // Active yesterday
        },
        {
            studentId: { _id: GRAD_STUDENT_ID, name: 'Maya Kim', email: 'maya@luma.dev' },
            courseId: COURSE_ID,
            status: 'completed',
            enrolledAt: new Date(now - 15 * 86400000),
            lastAccessedAt: new Date(now - 2 * 86400000)
        }
    ]
});

Progress.find = () => ({
    select() {
        return this;
    },
    lean: async () => [
        {
            studentId: AT_RISK_STUDENT_ID,
            courseId: COURSE_ID,
            completedLessons: [{ lessonId: 'les_1' }],
            percentage: 25,
            isCompleted: false
        },
        {
            studentId: STEADY_STUDENT_ID,
            courseId: COURSE_ID,
            completedLessons: [{ lessonId: 'les_1' }],
            percentage: 75,
            isCompleted: false
        },
        {
            studentId: GRAD_STUDENT_ID,
            courseId: COURSE_ID,
            completedLessons: [{ lessonId: 'les_1' }, { lessonId: 'les_2' }],
            percentage: 100,
            isCompleted: true
        }
    ]
});

QuizSubmission.find = () => ({
    select() {
        return this;
    },
    lean: async () => [
        // Risky Sam failed both attempts on q_hard
        {
            studentId: AT_RISK_STUDENT_ID,
            courseId: COURSE_ID,
            lessonId: 'les_2',
            scorePercentage: 50,
            passed: false,
            attemptNumber: 1,
            answers: [
                { questionId: 'q_easy', isCorrect: true },
                { questionId: 'q_hard', isCorrect: false }
            ]
        },
        {
            studentId: AT_RISK_STUDENT_ID,
            courseId: COURSE_ID,
            lessonId: 'les_2',
            scorePercentage: 50,
            passed: false,
            attemptNumber: 2,
            answers: [
                { questionId: 'q_easy', isCorrect: true },
                { questionId: 'q_hard', isCorrect: false }
            ]
        },
        // Grad Maya got q_easy right, q_hard wrong on first try? Let's make Maya pass both so q_hard = 2/3 fail = 67% (>50%)
        {
            studentId: GRAD_STUDENT_ID,
            courseId: COURSE_ID,
            lessonId: 'les_2',
            scorePercentage: 100,
            passed: true,
            attemptNumber: 1,
            answers: [
                { questionId: 'q_easy', isCorrect: true },
                { questionId: 'q_hard', isCorrect: true }
            ]
        }
    ]
});

Notification.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc };
    notificationStore.push(created);
    return JSON.parse(JSON.stringify(created));
};

Certificate.findOne = (query) => {
    const found =
        query.certificateId === validCert.certificateId ? validCert : null;
    return {
        select() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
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

async function runDay24_25Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 24 & 25 ANALYTICS, ML RISK & VERIFY PORTAL   ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const instAuth = { authorization: `Bearer ${instructorToken}` };

    const analyticsRes = await invokeRequest('GET', '/api/analytics/instructor/courses', null, instAuth);
    const courseAnalytics = analyticsRes.body?.data?.courses?.[0];
    const funnel = courseAnalytics?.chapterFunnel || [];
    const quizDiff = courseAnalytics?.quizMetrics;
    const atRisk = analyticsRes.body?.data?.atRiskLearners || [];

    // AD1: Chapter Drop-off Funnel + Avg Time-Spent
    check(
        'AD1: Chapter Drop-off Funnel computes retention (100% -> 33%), drop-off (67%), & avgTimeSpent',
        analyticsRes.status === 200 &&
            funnel.length === 2 &&
            funnel[0].retentionRate === 100 &&
            funnel[1].retentionRate === 33 &&
            funnel[1].dropOffRate === 67 &&
            funnel[0].avgTimeSpentMinutes === 15,
        `Ch1: ${funnel[0]?.retentionRate}% (${funnel[0]?.avgTimeSpentMinutes}m) -> Ch2: ${funnel[1]?.retentionRate}% (-${funnel[1]?.dropOffRate}%)`
    );

    // AD2: Quiz Difficulty Index flags > 50% fail rate
    const hardQ = quizDiff?.questionDifficulty?.find((q) => q.questionId === 'q_hard');
    const easyQ = quizDiff?.questionDifficulty?.find((q) => q.questionId === 'q_easy');
    check(
        'AD2: Quiz Difficulty Index flags >50% failure question (q_hard: 67% fail)',
        quizDiff?.hardQuestionCount === 1 &&
            hardQ?.hardFlagged === true &&
            hardQ?.failureRate === 67 &&
            easyQ?.hardFlagged === false,
        `HardCount: ${quizDiff?.hardQuestionCount} | q_hardFail: ${hardQ?.failureRate}%`
    );

    // AD3: ML Dropout Risk Predictor classifies High vs Low risk and excludes completed grad
    const samPred = atRisk.find((r) => r.studentId === AT_RISK_STUDENT_ID.toString());
    const priyaPred = atRisk.find((r) => r.studentId === STEADY_STUDENT_ID.toString());
    const mayaPred = atRisk.find((r) => r.studentId === GRAD_STUDENT_ID.toString());
    check(
        'AD3: ML Risk Predictor classifies Risky Sam as High Risk, Priya Low/Med, excludes 100% grad',
        samPred?.riskLevel === 'High' &&
            samPred?.riskScore >= 70 &&
            Boolean(priyaPred) &&
            priyaPred.riskScore < samPred.riskScore &&
            !mayaPred,
        `Sam: ${samPred?.riskLevel} (${samPred?.riskScore}%) | Priya: ${priyaPred?.riskLevel} (${priyaPred?.riskScore}%)`
    );

    // AD4: Send motivational nudge to At-Risk learner
    const nudgeRes = await invokeRequest(
        'POST',
        '/api/analytics/instructor/nudge',
        {
            studentId: AT_RISK_STUDENT_ID.toString(),
            courseId: COURSE_ID.toString(),
            message: samPred?.suggestedNudge
        },
        instAuth
    );
    check(
        'AD4: Instructor sends live nudge notification to At-Risk student (200)',
        nudgeRes.status === 200 && notificationStore.length === 1,
        `NotificationsStored: ${notificationStore.length}`
    );

    // PV1: Public /api/certificates/verify/:certificateId validates without auth token & rejects fake ID
    const verifyOk = await invokeRequest('GET', `/api/certificates/verify/${validCert.certificateId}`);
    const verifyFake = await invokeRequest('GET', '/api/certificates/verify/LUMA-INVALID-0000');
    check(
        'PV1: Public Certificate Verification returns valid credential (200) & rejects fake ID (404)',
        verifyOk.status === 200 &&
            verifyOk.body?.data?.valid === true &&
            verifyOk.body?.data?.certificate?.studentName === 'Maya Kim' &&
            verifyFake.status === 404,
        `Valid: ${verifyOk.status} (${verifyOk.body?.data?.certificate?.studentName}) | Fake: ${verifyFake.status}`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay24_25Tests().catch((err) => {
    console.error('Fatal Day 24-25 suite error:', err);
    process.exit(1);
});
