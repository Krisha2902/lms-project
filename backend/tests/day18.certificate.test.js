/**
 * Axlero LMS - Day 18 Certificate of Completion Generator Test Suite
 * Verifies:
 * 1. Attempting to claim certificate before 100% progress returns 403
 * 2. Reaching 100% progress via ProgressService auto-issues an immutable Certificate with unique LUMA ID & verification hash
 * 3. Re-claiming / fetching returns the exact same immutable Certificate (idempotency)
 * 4. Public /api/certificates/verify/:certificateId validates authentic certificates & rejects forged IDs (404)
 * 5. GET /api/certificates/my lists student certificates (< 200ms)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day18_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const Certificate = require('../models/Certificate');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000601');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000602');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000660');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Full-Stack Certificate Architecture',
    slug: 'fullstack-certificate-architecture',
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_cert_1',
            title: 'Core Mastery',
            order: 1,
            lessons: [
                { lessonId: 'les_c1', title: 'Part 1: Foundations', contentType: 'video', order: 1 },
                { lessonId: 'les_c2', title: 'Part 2: Production Release', contentType: 'article', order: 2 }
            ]
        }
    ]
};

const progressStore = new Map();
const certificateStore = [];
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
        user = { _id: STUDENT_ID, name: 'Maya Kim', role: 'student', isActive: true };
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
    return { lean: async () => found };
};

Enrollment.findOneAndUpdate = async (query, update) => {
    if (
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
    ) {
        if (query.status && enrollmentState.status !== query.status) return null;
        if (update?.$set) Object.assign(enrollmentState, update.$set);
        return { ...enrollmentState };
    }
    return null;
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

    if (update.$set) Object.assign(existing, update.$set);
    progressStore.set(key, existing);
    return JSON.parse(JSON.stringify(existing));
};

Certificate.findOne = (query) => {
    const found =
        certificateStore.find((c) => {
            if (query.certificateId) return c.certificateId === query.certificateId;
            return (
                c.studentId.toString() === query.studentId?.toString() &&
                c.courseId.toString() === query.courseId?.toString()
            );
        }) || null;
    return {
        select() {
            return this;
        },
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

Certificate.find = (query) => {
    const matches = certificateStore.filter(
        (c) => c.studentId.toString() === query.studentId.toString()
    );
    return {
        sort() {
            return {
                lean: async () => matches.map((m) => JSON.parse(JSON.stringify(m)))
            };
        }
    };
};

Certificate.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc };
    certificateStore.push(created);
    return JSON.parse(JSON.stringify(created));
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
                resolve({
                    status: statusCode,
                    body: data,
                    latencyMs: Math.round(performance.now() - start)
                });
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

async function runDay18Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 18 CERTIFICATE OF COMPLETION GENERATOR SUITE ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const auth = { authorization: `Bearer ${studentToken}` };

    // CT1: Claiming certificate at 50% (< 100%) blocked with 403
    await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_c1' },
        auth
    );
    const earlyClaim = await invokeRequest(
        'POST',
        `/api/certificates/claim/${COURSE_ID.toString()}`,
        null,
        auth
    );
    check(
        'CT1: Certificate blocked when course progress is < 100% (403)',
        earlyClaim.status === 403,
        `Status: ${earlyClaim.status}`
    );

    // CT2: Completing final lesson (100%) auto-issues immutable Certificate
    const finishRes = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_c2' },
        auth
    );
    const autoCert = finishRes.body?.data?.certificate;
    check(
        'CT2: Hitting 100% auto-issues Certificate with LUMA ID & verificationHash',
        finishRes.status === 200 &&
            finishRes.body?.data?.progress?.percentage === 100 &&
            Boolean(autoCert?.certificateId?.startsWith('LUMA-')) &&
            Boolean(autoCert?.verificationHash) &&
            autoCert?.studentName === 'Maya Kim' &&
            autoCert?.instructorName === 'Dr. Elena Vance',
        `CertId: ${autoCert?.certificateId} | Hash: ${autoCert?.verificationHash?.slice(0, 12)}...`
    );

    // CT3: Subsequent Claim / Course lookup returns exact same immutable certificate (no duplicates)
    const claimAgain = await invokeRequest(
        'POST',
        `/api/certificates/claim/${COURSE_ID.toString()}`,
        null,
        auth
    );
    check(
        'CT3: Re-claiming returns same immutable Certificate (isNew=false, count=1)',
        claimAgain.status === 200 &&
            claimAgain.body?.data?.isNew === false &&
            claimAgain.body?.data?.certificate?.certificateId === autoCert?.certificateId &&
            certificateStore.length === 1,
        `StoredCount: ${certificateStore.length}`
    );

    // CT4: Public verify endpoint accepts valid certificateId & rejects unknown ID (404)
    const verifyOk = await invokeRequest(
        'GET',
        `/api/certificates/verify/${autoCert.certificateId}`
    );
    const verifyFake = await invokeRequest('GET', '/api/certificates/verify/LUMA-0000-FAKE');
    check(
        'CT4: Public /verify/:certificateId validates authentic credential & rejects forged ID (404)',
        verifyOk.status === 200 &&
            verifyOk.body?.data?.valid === true &&
            verifyOk.body?.data?.certificate?.courseTitle === sampleCourse.title &&
            verifyFake.status === 404,
        `Valid: ${verifyOk.status} | Fake: ${verifyFake.status}`
    );

    // CT5: GET /api/certificates/my returns student certificates (< 200ms)
    const myCerts = await invokeRequest('GET', '/api/certificates/my', null, auth);
    check(
        'CT5: GET /api/certificates/my returns earned certificates (< 200ms)',
        myCerts.status === 200 &&
            myCerts.body?.data?.count === 1 &&
            myCerts.latencyMs < 200,
        `Count: ${myCerts.body?.data?.count} | Latency: ${myCerts.latencyMs}ms`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay18Tests().catch((err) => {
    console.error('Fatal Day 18 suite error:', err);
    process.exit(1);
});
