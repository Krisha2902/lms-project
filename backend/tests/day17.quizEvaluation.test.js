/**
 * Axlero LMS - Day 17 Interactive Student Quiz Evaluation Test Suite
 * Verifies:
 * 1. Direct ProgressService completion blocked until quiz is passed (403)
 * 2. Score < 80% fails, returns wrong-question explanation without leaking correctOptionIndex, and keeps next lesson locked
 * 3. Score >= 80% passes, triggers ProgressService completion, and unlocks next lesson
 * 4. Max attempts limit enforced (403 when exhausted)
 * 5. GET /api/quizzes/:courseId/lessons/:lessonId/status accurately reports attempts & review (< 200ms)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day17_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000501');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000502');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000560');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Interactive Quiz Evaluation Mastery',
    slug: 'interactive-quiz-evaluation-mastery',
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_ev_1',
            title: 'Assessment Pipeline',
            order: 1,
            lessons: [
                {
                    lessonId: 'les_intro',
                    title: 'Quiz Preparation',
                    contentType: 'article',
                    textContent: 'Read carefully before attempting the quiz.',
                    order: 1
                },
                {
                    lessonId: 'les_quiz_main',
                    title: 'Midterm Checkpoint Quiz',
                    contentType: 'quiz',
                    order: 2,
                    quiz: {
                        passingScorePercentage: 80,
                        maxAttemptsAllowed: 3,
                        questions: [
                            {
                                questionId: 'q_1',
                                questionText: 'Which HTTP status means Forbidden?',
                                options: ['401', '403', '404'],
                                correctOptionIndex: 1,
                                explanation: '403 indicates valid auth but insufficient permission.'
                            },
                            {
                                questionId: 'q_2',
                                questionText: 'Which Mongoose method avoids hydration overhead?',
                                options: ['.lean()', '.save()', '.validate()'],
                                correctOptionIndex: 0,
                                explanation: '.lean() returns lightweight plain objects.'
                            },
                            {
                                questionId: 'q_3',
                                questionText: 'Which operator prevents duplicate array items?',
                                options: ['$push', '$addToSet', '$pop'],
                                correctOptionIndex: 1,
                                explanation: '$addToSet only inserts if not already present.'
                            },
                            {
                                questionId: 'q_4',
                                questionText: 'Where should password hashes live on User model?',
                                options: ['select: false', 'plain JSON', 'query string'],
                                correctOptionIndex: 0,
                                explanation: 'select: false excludes sensitive hashes by default.'
                            },
                            {
                                questionId: 'q_5',
                                questionText: 'Target API latency SLA for progress sync?',
                                options: ['< 200ms', '2000ms', '5000ms'],
                                correctOptionIndex: 0,
                                explanation: 'Axlero LMS enforces sub-200ms progress latency.'
                            }
                        ]
                    }
                },
                {
                    lessonId: 'les_after_quiz',
                    title: 'Post-Quiz Advanced Lesson',
                    contentType: 'video',
                    videoUrl: 'https://cdn.example.com/advanced.mp4',
                    order: 3
                },
                {
                    lessonId: 'les_quiz_strict',
                    title: 'Strict 2-Attempt Quiz',
                    contentType: 'quiz',
                    order: 4,
                    quiz: {
                        passingScorePercentage: 80,
                        maxAttemptsAllowed: 2,
                        questions: [
                            {
                                questionId: 'qs_1',
                                questionText: '2 + 2 = ?',
                                options: ['3', '4'],
                                correctOptionIndex: 1,
                                explanation: 'Two plus two equals four.'
                            }
                        ]
                    }
                }
            ]
        }
    ]
};

// In-memory Mongoose stores
const progressStore = new Map();
const submissionStore = [];
const enrollmentState = {
    _id: new mongoose.Types.ObjectId(),
    studentId: STUDENT_ID,
    courseId: COURSE_ID,
    status: 'active',
    lastAccessedAt: new Date()
};

User.findById = (id) => {
    const user =
        id.toString() === STUDENT_ID.toString()
            ? { _id: STUDENT_ID, name: 'Quiz Learner', role: 'student', isActive: true }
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

QuizSubmission.find = (query) => {
    const matches = submissionStore.filter(
        (s) =>
            s.studentId.toString() === query.studentId.toString() &&
            s.courseId.toString() === query.courseId.toString() &&
            s.lessonId === query.lessonId
    );
    return {
        sort() {
            return {
                lean: async () =>
                    [...matches]
                        .sort((a, b) => b.attemptNumber - a.attemptNumber)
                        .map((m) => JSON.parse(JSON.stringify(m)))
            };
        }
    };
};

QuizSubmission.findOne = (query) => {
    const found =
        submissionStore.find(
            (s) =>
                s.studentId.toString() === query.studentId.toString() &&
                s.courseId.toString() === query.courseId.toString() &&
                s.lessonId === query.lessonId &&
                (query.passed === undefined || s.passed === query.passed)
        ) || null;
    return { lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null) };
};

QuizSubmission.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc };
    submissionStore.push(created);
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
                    raw: JSON.stringify(data),
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            send(data) {
                resolve({
                    status: statusCode,
                    body: data,
                    raw: String(data),
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            end() {
                resolve({ status: statusCode, body: null, raw: '', latencyMs: Math.round(performance.now() - start) });
            }
        };

        app.handle(req, res);
    });
}

async function runDay17Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 17 INTERACTIVE QUIZ EVALUATION TEST SUITE    ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const auth = { authorization: `Bearer ${studentToken}` };

    // Complete prerequisite Lesson 1 (les_intro)
    await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_intro' },
        auth
    );

    // QE1: Direct ProgressService bypass on quiz lesson rejected with 403
    const bypassRes = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_quiz_main' },
        auth
    );
    check(
        'QE1: Manual complete-lesson blocked on quiz lesson before passing (403)',
        bypassRes.status === 403,
        `Status: ${bypassRes.status} | Msg: "${bypassRes.body?.message}"`
    );

    // QE2: Submit 3/5 correct (60% < 80%) -> Fails, explains wrong answers without leaking key, keeps next lesson locked
    const failSubmit = await invokeRequest(
        'POST',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_main/submit`,
        {
            answers: [
                { questionId: 'q_1', selectedOptionIndex: 1 }, // correct
                { questionId: 'q_2', selectedOptionIndex: 0 }, // correct
                { questionId: 'q_3', selectedOptionIndex: 1 }, // correct
                { questionId: 'q_4', selectedOptionIndex: 2 }, // wrong
                { questionId: 'q_5', selectedOptionIndex: 2 } // wrong
            ]
        },
        auth
    );
    const nextLockedCheck = await invokeRequest(
        'PATCH',
        '/api/progress/current-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_after_quiz' },
        auth
    );
    const wrongItemReview = failSubmit.body?.data?.review?.find((r) => r.questionId === 'q_4');
    check(
        'QE2: Score < 80% (60%) fails, gives explanation without answer key, keeps next lesson locked',
        failSubmit.status === 200 &&
            failSubmit.body?.data?.submission?.scorePercentage === 60 &&
            failSubmit.body?.data?.submission?.passed === false &&
            Boolean(wrongItemReview?.explanation) &&
            !failSubmit.raw.includes('correctOptionIndex') &&
            nextLockedCheck.status === 403,
        `Score: ${failSubmit.body?.data?.submission?.scorePercentage}% | NextLessonLockedStatus: ${nextLockedCheck.status}`
    );

    // QE3: Retry and score 4/5 (80% >= 80%) -> Passes, triggers ProgressService, unlocks les_after_quiz
    const passSubmit = await invokeRequest(
        'POST',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_main/submit`,
        {
            answers: [
                { questionId: 'q_1', selectedOptionIndex: 1 },
                { questionId: 'q_2', selectedOptionIndex: 0 },
                { questionId: 'q_3', selectedOptionIndex: 1 },
                { questionId: 'q_4', selectedOptionIndex: 0 },
                { questionId: 'q_5', selectedOptionIndex: 1 } // wrong -> 4/5 = 80%
            ]
        },
        auth
    );
    const nextUnlockedSync = await invokeRequest(
        'PATCH',
        '/api/progress/current-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_after_quiz' },
        auth
    );
    const completeAfterQuiz = await invokeRequest(
        'POST',
        '/api/progress/complete-lesson',
        { courseId: COURSE_ID.toString(), lessonId: 'les_after_quiz' },
        auth
    );
    check(
        'QE3: Score >= 80% (80%) passes, triggers ProgressService (50%), & unlocks next lesson',
        passSubmit.status === 200 &&
            passSubmit.body?.data?.submission?.passed === true &&
            passSubmit.body?.data?.submission?.scorePercentage === 80 &&
            passSubmit.body?.data?.progress?.percentage === 50 &&
            passSubmit.body?.data?.nextLessonId === 'les_after_quiz' &&
            nextUnlockedSync.status === 200 &&
            completeAfterQuiz.status === 200 &&
            completeAfterQuiz.body?.data?.progress?.percentage === 75,
        `QuizPct: ${passSubmit.body?.data?.progress?.percentage}% | AfterUnlockPct: ${completeAfterQuiz.body?.data?.progress?.percentage}%`
    );

    // QE4: Enforce maxAttemptsAllowed (2 wrong tries on strict 2-attempt quiz block 3rd try with 403)
    await invokeRequest(
        'POST',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_strict/submit`,
        { answers: [{ questionId: 'qs_1', selectedOptionIndex: 0 }] },
        auth
    );
    await invokeRequest(
        'POST',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_strict/submit`,
        { answers: [{ questionId: 'qs_1', selectedOptionIndex: 0 }] },
        auth
    );
    const thirdAttemptBlocked = await invokeRequest(
        'POST',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_strict/submit`,
        { answers: [{ questionId: 'qs_1', selectedOptionIndex: 1 }] },
        auth
    );
    check(
        'QE4: Max attempts limit (2) blocks 3rd submission (403)',
        thirdAttemptBlocked.status === 403,
        `Status: ${thirdAttemptBlocked.status} | Msg: "${thirdAttemptBlocked.body?.message}"`
    );

    // QE5: GET /api/quizzes/:courseId/lessons/:lessonId/status reports history & remaining attempts (< 200ms)
    const statusRes = await invokeRequest(
        'GET',
        `/api/quizzes/${COURSE_ID}/lessons/les_quiz_main/status`,
        null,
        auth
    );
    check(
        'QE5: GET quiz status returns attemptsUsed=2, hasPassed=true, bestScore=80 (< 200ms)',
        statusRes.status === 200 &&
            statusRes.body?.data?.hasPassed === true &&
            statusRes.body?.data?.attemptsUsed === 2 &&
            statusRes.body?.data?.bestScore === 80 &&
            statusRes.latencyMs < 200,
        `Attempts: ${statusRes.body?.data?.attemptsUsed} | Best: ${statusRes.body?.data?.bestScore}% | Latency: ${statusRes.latencyMs}ms`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay17Tests().catch((err) => {
    console.error('Fatal Day 17 suite error:', err);
    process.exit(1);
});
