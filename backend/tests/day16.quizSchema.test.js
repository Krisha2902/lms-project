/**
 * Axlero LMS - Day 16 Quiz Engine Architecture & Schema Test Suite
 * Verifies:
 * 1. Course Lesson Quiz schema & QuizSubmission schema constraints
 * 2. Creating a quiz lesson with multiple questions & validation guards (400/403)
 * 3. Atomic PUT /api/courses/:id/chapters/:chapterId/lessons/:lessonId/quiz
 * 4. Reorder endpoint preserves saved quiz question bank
 * 5. Student/public endpoints redact correctOptionIndex & explanation
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day16_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const QuizSubmission = require('../models/QuizSubmission');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000401');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000402');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000460');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const storedCourse = {
    _id: COURSE_ID,
    title: 'Quiz Architecture Course',
    slug: 'quiz-architecture-course',
    description: 'Deep dive into assessment design',
    category: 'Development',
    instructorId: INSTRUCTOR_ID,
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_q_1',
            title: 'Module 1',
            order: 1,
            summary: '',
            lessons: [
                {
                    lessonId: 'les_sibling',
                    title: 'Intro Video',
                    order: 1,
                    contentType: 'video',
                    videoUrl: 'https://cdn.example.com/intro.mp4',
                    textContent: '',
                    quiz: null,
                    durationMinutes: 6,
                    isFreePreview: false
                }
            ]
        }
    ]
};

// Stub Mongoose lookups cleanly in-memory
User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_ID.toString()) {
        user = { _id: STUDENT_ID, name: 'Quiz Student', role: 'student', isActive: true };
    } else if (idStr === INSTRUCTOR_ID.toString()) {
        user = { _id: INSTRUCTOR_ID, name: 'Quiz Instructor', role: 'instructor', isActive: true };
    }
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

Course.findOne = (query) => {
    const match = query?.slug === storedCourse.slug ? storedCourse : null;
    return {
        populate() {
            return this;
        },
        lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null)
    };
};

Course.findById = (id) => {
    const match = id.toString() === COURSE_ID.toString() ? storedCourse : null;
    return {
        select() {
            return this;
        },
        lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null)
    };
};

Course.findOneAndUpdate = (query, update, options = {}) => ({
    select: () => ({
        lean: async () => {
            if (query._id.toString() !== COURSE_ID.toString()) return null;

            if (update.$push && update.$push['chapters.$.lessons']) {
                const ch = storedCourse.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                if (ch) ch.lessons.push(update.$push['chapters.$.lessons']);
            } else if (update.$set && options.arrayFilters) {
                const chId = options.arrayFilters[0]['ch.chapterId'];
                const lesId = options.arrayFilters[1]['les.lessonId'];
                const ch = storedCourse.chapters.find((c) => c.chapterId === chId);
                const les = ch?.lessons.find((l) => l.lessonId === lesId);
                if (les) {
                    if (update.$set['chapters.$[ch].lessons.$[les].contentType']) {
                        les.contentType = update.$set['chapters.$[ch].lessons.$[les].contentType'];
                    }
                    if (update.$set['chapters.$[ch].lessons.$[les].quiz'] !== undefined) {
                        les.quiz = update.$set['chapters.$[ch].lessons.$[les].quiz'];
                    }
                }
            }

            return JSON.parse(JSON.stringify(storedCourse));
        }
    })
});

Course.findByIdAndUpdate = (id, update) => ({
    select: () => ({
        lean: async () => {
            if (id.toString() !== COURSE_ID.toString()) return null;
            if (update?.$set?.chapters) {
                storedCourse.chapters = JSON.parse(JSON.stringify(update.$set.chapters));
            }
            return JSON.parse(JSON.stringify(storedCourse));
        }
    })
});

Enrollment.findOne = (query) => {
    const found =
        query.studentId?.toString() === STUDENT_ID.toString() &&
        query.courseId?.toString() === COURSE_ID.toString()
            ? { _id: new mongoose.Types.ObjectId(), studentId: STUDENT_ID, courseId: COURSE_ID, status: 'active' }
            : null;
    return { lean: async () => found };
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

async function runDay16Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 16 QUIZ ENGINE ARCHITECTURE & SCHEMA SUITE   ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const instructorAuth = { authorization: `Bearer ${instructorToken}` };
    const studentAuth = { authorization: `Bearer ${studentToken}` };

    // QZ1: Mongoose QuizSubmission & Course Quiz subdocument schema validation
    const validSub = new QuizSubmission({
        studentId: STUDENT_ID,
        courseId: COURSE_ID,
        lessonId: 'les_quiz_1',
        answers: [{ questionId: 'q_1', selectedOptionIndex: 1, isCorrect: true }],
        scorePercentage: 100,
        correctCount: 1,
        totalQuestions: 1,
        passed: true,
        attemptNumber: 1
    });
    const invalidCourse = new Course({
        title: 'Bad Options Course',
        description: 'Testing nested option length validation',
        category: 'Development',
        instructorId: INSTRUCTOR_ID,
        chapters: [
            {
                chapterId: 'ch_x',
                title: 'C1',
                order: 1,
                lessons: [
                    {
                        lessonId: 'les_x',
                        title: 'Q1',
                        order: 1,
                        contentType: 'quiz',
                        quiz: {
                            passingScorePercentage: 80,
                            maxAttemptsAllowed: 3,
                            questions: [{ questionText: 'Only 1 opt?', options: ['A'], correctOptionIndex: 0 }]
                        }
                    }
                ]
            }
        ]
    });
    check(
        'QZ1: QuizSubmission schema passes valid payload & Course rejects < 2 quiz options',
        !validSub.validateSync() && Boolean(invalidCourse.validateSync()),
        'Schema constraints active'
    );

    // QZ2: Validation rejects invalid correctOptionIndex when creating a quiz lesson (400)
    const qz2 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/ch_q_1/lessons`,
        {
            title: 'Invalid Quiz',
            contentType: 'quiz',
            quiz: {
                passingScorePercentage: 80,
                maxAttemptsAllowed: 3,
                questions: [
                    {
                        questionText: '2 + 2 = ?',
                        options: ['3', '4'],
                        correctOptionIndex: 5
                    }
                ]
            }
        },
        instructorAuth
    );
    check(
        'QZ2: Rejects quiz with out-of-range correctOptionIndex (400)',
        qz2.status === 400,
        `Status: ${qz2.status} | Msg: "${qz2.body?.message}"`
    );

    // QZ3: Instructor creates a multi-question quiz lesson cleanly (201)
    const qz3 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/ch_q_1/lessons`,
        {
            title: 'Module 1 Architecture Quiz',
            contentType: 'quiz',
            textContent: 'Score at least 80% to pass.',
            durationMinutes: 12,
            isFreePreview: true,
            quiz: {
                passingScorePercentage: 80,
                maxAttemptsAllowed: 3,
                questions: [
                    {
                        questionText: 'Which HTTP status indicates Forbidden?',
                        options: ['401', '403', '404'],
                        correctOptionIndex: 1,
                        explanation: '403 Forbidden means authenticated but lacking role/permission.'
                    },
                    {
                        questionText: 'Which operator atomically appends unique items in MongoDB?',
                        options: ['$addToSet', '$unset', '$rename'],
                        correctOptionIndex: 0,
                        explanation: '$addToSet prevents duplicate entries.'
                    }
                ]
            }
        },
        instructorAuth
    );
    const createdQuizLessonId = qz3.body?.data?.lesson?.lessonId;
    check(
        'QZ3: Instructor saves multi-question quiz lesson (201)',
        qz3.status === 201 &&
            Boolean(createdQuizLessonId) &&
            qz3.body?.data?.lesson?.quiz?.questions?.length === 2 &&
            qz3.body?.data?.lesson?.quiz?.questions?.[0]?.correctOptionIndex === 1,
        `LessonId: ${createdQuizLessonId} | Questions: ${qz3.body?.data?.lesson?.quiz?.questions?.length}`
    );

    // QZ4: Student RBAC blocked from modifying quiz question bank (403)
    const qz4 = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/chapters/ch_q_1/lessons/${createdQuizLessonId}/quiz`,
        {
            passingScorePercentage: 75,
            maxAttemptsAllowed: 2,
            questions: [
                {
                    questionText: 'Hacked question?',
                    options: ['Yes', 'No'],
                    correctOptionIndex: 0
                }
            ]
        },
        studentAuth
    );
    check('QZ4: Student blocked from editing quiz bank (403)', qz4.status === 403, `Status: ${qz4.status}`);

    // QZ5: Instructor updates quiz atomically via PUT .../quiz without altering sibling video lesson
    const qz5 = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/chapters/ch_q_1/lessons/${createdQuizLessonId}/quiz`,
        {
            passingScorePercentage: 75,
            maxAttemptsAllowed: 4,
            questions: [
                {
                    questionText: 'Updated Question 1: Which layer runs before controllers?',
                    options: ['Middleware', 'CSS', 'HTML'],
                    correctOptionIndex: 0,
                    explanation: 'Middleware runs in the Express request pipeline before route handlers.'
                },
                {
                    questionText: 'Updated Question 2: Which method strips Mongoose document wrappers?',
                    options: ['.populate()', '.lean()', '.sort()'],
                    correctOptionIndex: 1,
                    explanation: '.lean() returns plain JavaScript objects for faster read latency.'
                },
                {
                    questionText: 'Updated Question 3: Default quiz passing score?',
                    options: ['50%', '80%', '100%'],
                    correctOptionIndex: 1,
                    explanation: 'Default passing score is 80%.'
                }
            ]
        },
        instructorAuth
    );
    const siblingAfter = storedCourse.chapters[0].lessons.find((l) => l.lessonId === 'les_sibling');
    check(
        'QZ5: Atomic PUT .../quiz updates 3 questions & preserves sibling lesson',
        qz5.status === 200 &&
            qz5.body?.data?.quiz?.questions?.length === 3 &&
            qz5.body?.data?.quiz?.passingScorePercentage === 75 &&
            siblingAfter?.title === 'Intro Video',
        `Questions: ${qz5.body?.data?.quiz?.questions?.length} | Sibling Intact: "${siblingAfter?.title}"`
    );

    // QZ6: Reorder endpoint preserves saved quiz questions & answer keys
    const qz6 = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/curriculum/reorder`,
        { chapters: storedCourse.chapters },
        instructorAuth
    );
    const quizAfterReorder = qz6.body?.data?.chapters?.[0]?.lessons?.find(
        (l) => l.lessonId === createdQuizLessonId
    );
    check(
        'QZ6: Curriculum reorder preserves full quiz question bank',
        qz6.status === 200 &&
            quizAfterReorder?.quiz?.questions?.length === 3 &&
            quizAfterReorder?.quiz?.questions?.[2]?.correctOptionIndex === 1,
        `Preserved Questions: ${quizAfterReorder?.quiz?.questions?.length}`
    );

    // QZ7: Student/public endpoints NEVER leak correctOptionIndex or explanation
    const studentContent = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/${createdQuizLessonId}/content`,
        null,
        studentAuth
    );
    const publicSlug = await invokeRequest('GET', `/api/courses/${storedCourse.slug}`);
    const leakedInContent =
        studentContent.raw.includes('correctOptionIndex') ||
        studentContent.raw.includes('explanation');
    const leakedInSlug =
        publicSlug.raw.includes('correctOptionIndex') ||
        publicSlug.raw.includes('explanation');
    check(
        'QZ7: Student /content & public /:slug redact correctOptionIndex & explanation',
        studentContent.status === 200 &&
            studentContent.body?.data?.lesson?.quiz?.questions?.length === 3 &&
            !leakedInContent &&
            !leakedInSlug,
        `ContentQ: ${studentContent.body?.data?.lesson?.quiz?.questions?.length} | AnswerLeaked: ${
            leakedInContent || leakedInSlug
        }`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay16Tests().catch((err) => {
    console.error('Fatal Day 16 suite error:', err);
    process.exit(1);
});
