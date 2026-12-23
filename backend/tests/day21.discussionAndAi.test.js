/**
 * Axlero LMS - Day 21 Lesson Q&A Forum, Ask Luma AI RAG Tutor & AI Quiz Generator Suite
 * Verifies:
 * 1. Enrolled student posts timestamped Q&A thread (videoTimestamp=165 -> 02:45), upvotes, & outsider blocked (403)
 * 2. Instructor reply automatically sets isVerifiedAnswer=true & hasVerifiedAnswer=true
 * 3. Ask Luma AI RAG Tutor answers grounded in active lesson textContent + returns citations (< 200ms)
 * 4. 1-Click Instructor AI Quiz Auto-Generator produces schema-valid MCQs & blocks students (403)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day21_suite';
process.env.NODE_ENV = 'test';
delete process.env.GEMINI_API_KEY; // Deterministic local RAG & NLP verification

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const DiscussionThread = require('../models/DiscussionThread');
const { normalizeAndValidateQuiz } = require('../utils/quizValidator');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000901');
const OUTSIDER_ID = new mongoose.Types.ObjectId('674500000000000000000902');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000903');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000960');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const outsiderToken = jwt.sign({ id: OUTSIDER_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Full-Stack Security & State',
    subtitle: 'JWT middleware and atomic MongoDB patterns',
    description: 'Deep dive into protecting REST routes and array updates.',
    instructorId: INSTRUCTOR_ID,
    chapters: [
        {
            chapterId: 'ch_21_1',
            title: 'Middleware Pipelines',
            summary: 'How protect and restrictTo work.',
            order: 1,
            lessons: [
                {
                    lessonId: 'les_21_1',
                    title: 'JWT Verification & RBAC',
                    contentType: 'article',
                    textContent:
                        '# JWT Authentication Flow\n\nOur `protect` middleware extracts the Bearer token, calls `jwt.verify`, and attaches `req.user`.\n\n## Atomic Progress Updates\nWe use MongoDB `$addToSet` with unique compound indexes to prevent duplicate lesson completion counts.',
                    durationMinutes: 12,
                    isFreePreview: false
                }
            ]
        }
    ]
};

const threadStore = [];

User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_ID.toString()) {
        user = { _id: STUDENT_ID, name: 'Alex Learner', role: 'student', isActive: true };
    } else if (idStr === OUTSIDER_ID.toString()) {
        user = { _id: OUTSIDER_ID, name: 'Non-Enrolled User', role: 'student', isActive: true };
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

Enrollment.findOne = (query) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
            ? { _id: new mongoose.Types.ObjectId(), studentId: STUDENT_ID, courseId: COURSE_ID, status: 'active' }
            : null;
    return { lean: async () => found };
};

DiscussionThread.find = (query) => {
    const matches = threadStore.filter(
        (t) =>
            t.courseId.toString() === query.courseId.toString() &&
            t.lessonId === query.lessonId
    );
    return {
        sort() {
            return {
                lean: async () =>
                    [...matches].reverse().map((m) => JSON.parse(JSON.stringify(m)))
            };
        }
    };
};

DiscussionThread.findById = (id) => {
    const found = threadStore.find((t) => t._id.toString() === id.toString()) || null;
    return {
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

DiscussionThread.create = async (doc) => {
    const created = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        createdAt: new Date()
    };
    threadStore.push(created);
    return JSON.parse(JSON.stringify(created));
};

DiscussionThread.findByIdAndUpdate = (id, update) => ({
    lean: async () => {
        const target = threadStore.find((t) => t._id.toString() === id.toString());
        if (!target) return null;

        if (update.$push?.replies) {
            target.replies.push(update.$push.replies);
        }
        if (update.$set) {
            Object.assign(target, update.$set);
        }
        if (update.$addToSet?.upvotes) {
            const val = update.$addToSet.upvotes.toString();
            if (!target.upvotes.some((u) => u.toString() === val)) {
                target.upvotes.push(update.$addToSet.upvotes);
            }
        }
        if (update.$pull?.upvotes) {
            const val = update.$pull.upvotes.toString();
            target.upvotes = target.upvotes.filter((u) => u.toString() !== val);
        }

        return JSON.parse(JSON.stringify(target));
    }
});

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

async function runDay21Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 21 Q&A FORUM, RAG TUTOR & AI QUIZ GENERATOR  ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const studentAuth = { authorization: `Bearer ${studentToken}` };
    const outsiderAuth = { authorization: `Bearer ${outsiderToken}` };
    const instructorAuth = { authorization: `Bearer ${instructorToken}` };

    // D21-1: Unenrolled user blocked (403) from locked lesson Q&A
    const blockedQa = await invokeRequest(
        'GET',
        `/api/discussions/${COURSE_ID}/lessons/les_21_1`,
        null,
        outsiderAuth
    );
    check('D21-1: Unenrolled student blocked from lesson Q&A (403)', blockedQa.status === 403, `Status: ${blockedQa.status}`);

    // D21-2: Enrolled student posts timestamped question (videoTimestamp=165s) & upvotes
    const createdQa = await invokeRequest(
        'POST',
        `/api/discussions/${COURSE_ID}/lessons/les_21_1`,
        {
            title: 'At 02:45, why do we use $addToSet instead of $push?',
            content: 'Would $push create duplicate completion entries if clicked twice?',
            videoTimestamp: 165
        },
        studentAuth
    );
    const threadId = createdQa.body?.data?.thread?._id;
    const upvoteRes = await invokeRequest('POST', `/api/discussions/${threadId}/upvote`, null, studentAuth);
    check(
        'D21-2: Student posts timestamped Q&A thread (165s) & toggles upvote',
        createdQa.status === 201 &&
            createdQa.body?.data?.thread?.videoTimestamp === 165 &&
            upvoteRes.status === 200 &&
            upvoteRes.body?.data?.thread?.upvoteCount === 1 &&
            upvoteRes.body?.data?.thread?.hasUpvoted === true,
        `Timestamp: ${createdQa.body?.data?.thread?.videoTimestamp}s | Upvotes: ${upvoteRes.body?.data?.thread?.upvoteCount}`
    );

    // D21-3: Instructor reply marks thread as hasVerifiedAnswer & isVerifiedAnswer=true
    const replyRes = await invokeRequest(
        'POST',
        `/api/discussions/${threadId}/replies`,
        { content: 'Yes! $addToSet prevents duplicates atomically at the MongoDB document level.' },
        instructorAuth
    );
    const listSorted = await invokeRequest(
        'GET',
        `/api/discussions/${COURSE_ID}/lessons/les_21_1?sort=top`,
        null,
        studentAuth
    );
    check(
        'D21-3: Instructor reply sets Verified Answer badge cleanly',
        replyRes.status === 201 &&
            replyRes.body?.data?.reply?.isVerifiedAnswer === true &&
            replyRes.body?.data?.thread?.hasVerifiedAnswer === true &&
            listSorted.status === 200 &&
            listSorted.body?.data?.count === 1,
        `Verified: ${replyRes.body?.data?.thread?.hasVerifiedAnswer} | Replies: ${replyRes.body?.data?.thread?.replies?.length}`
    );

    // D21-4: Context-Aware Ask Luma AI Tutor returns grounded explanation with citations
    const tutorRes = await invokeRequest(
        'POST',
        `/api/ai/tutor/${COURSE_ID}/lessons/les_21_1`,
        { question: 'How does protect middleware handle Bearer JWT verification?', videoTimestamp: 95 },
        studentAuth
    );
    check(
        'D21-4: Ask Luma AI Tutor responds grounded in active lesson notes + citations',
        tutorRes.status === 200 &&
            tutorRes.body?.data?.grounded === true &&
            tutorRes.body?.data?.answer?.includes('protect') &&
            Array.isArray(tutorRes.body?.data?.citations) &&
            tutorRes.body?.data?.citations.length > 0 &&
            tutorRes.latencyMs < 200,
        `Provider: ${tutorRes.body?.data?.provider} | Citations: ${tutorRes.body?.data?.citations?.length} | Latency: ${tutorRes.latencyMs}ms`
    );

    // D21-5: 1-Click Instructor AI Quiz Generator validates RBAC (403 student) & returns schema-valid MCQs
    const studentAiGen = await invokeRequest(
        'POST',
        '/api/ai/generate-quiz',
        { sourceText: 'protect middleware verifies JWT tokens before calling next().' },
        studentAuth
    );
    const instAiGen = await invokeRequest(
        'POST',
        '/api/ai/generate-quiz',
        {
            lessonTitle: 'Middleware Security',
            questionCount: 3,
            passingScorePercentage: 80,
            sourceText:
                'protect middleware: Extracts Bearer JWT token and verifies user identity.\n$addToSet: Appends unique lesson entries without duplicates.\narrayFilters: Pinpoints specific nested array elements without mutating siblings.'
        },
        instructorAuth
    );
    const schemaCheck = normalizeAndValidateQuiz(instAiGen.body?.data?.quiz, {
        requireQuestions: true
    });
    check(
        'D21-5: Instructor AI Quiz Generator outputs 3 schema-valid MCQs & blocks students (403)',
        studentAiGen.status === 403 &&
            instAiGen.status === 200 &&
            instAiGen.body?.data?.generatedCount === 3 &&
            schemaCheck.valid === true,
        `Generated: ${instAiGen.body?.data?.generatedCount} | ValidSchema: ${schemaCheck.valid} | Provider: ${instAiGen.body?.data?.provider}`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay21Tests().catch((err) => {
    console.error('Fatal Day 21 suite error:', err);
    process.exit(1);
});
