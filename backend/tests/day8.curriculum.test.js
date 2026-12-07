/**
 * Axlero LMS - Day 8 Atomic Backend Mutations for Nested Curriculum Test Suite
 * Verifies $push, $set (positional & arrayFilters), and $pull operations without sibling corruption.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day8_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const OTHER_INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000009');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000020');

const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const otherInstructorToken = jwt.sign({ id: OTHER_INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

User.findById = (id) => {
    const idStr = id.toString();
    if (idStr === INSTRUCTOR_ID.toString()) {
        return { _id: INSTRUCTOR_ID, name: 'Elena', role: 'instructor', isActive: true };
    }
    if (idStr === OTHER_INSTRUCTOR_ID.toString()) {
        return { _id: OTHER_INSTRUCTOR_ID, name: 'Other', role: 'instructor', isActive: true };
    }
    return null;
};

// In-memory Mongo-like store simulating atomic $push, $set, and $pull
let dbCourse = {
    _id: COURSE_ID,
    title: 'Design Systems Mastery',
    instructorId: INSTRUCTOR_ID,
    chapters: [
        {
            chapterId: 'ch_1',
            title: 'Chapter 1: Tokens',
            order: 1,
            summary: 'Color and spacing tokens',
            lessons: [
                {
                    lessonId: 'les_1',
                    title: 'Intro to Tokens',
                    order: 1,
                    contentType: 'video',
                    videoUrl: 'https://example.com/1.mp4',
                    textContent: '',
                    durationMinutes: 8,
                    isFreePreview: true
                },
                {
                    lessonId: 'les_2',
                    title: 'Sibling Lesson Untouched',
                    order: 2,
                    contentType: 'article',
                    videoUrl: '',
                    textContent: 'Original sibling article content',
                    durationMinutes: 12,
                    isFreePreview: false
                }
            ]
        }
    ]
};

Course.findById = (id) => ({
    select: () => ({
        lean: async () => (id.toString() === COURSE_ID.toString() ? JSON.parse(JSON.stringify(dbCourse)) : null)
    })
});

Course.findByIdAndUpdate = (id, update) => ({
    select: () => ({
        lean: async () => {
            if (update.$push && update.$push.chapters) {
                dbCourse.chapters.push(update.$push.chapters);
            }
            if (update.$pull && update.$pull.chapters) {
                dbCourse.chapters = dbCourse.chapters.filter(
                    (c) => c.chapterId !== update.$pull.chapters.chapterId
                );
            }
            if (update.$set && update.$set.chapters) {
                dbCourse.chapters = update.$set.chapters;
            }
            return JSON.parse(JSON.stringify(dbCourse));
        }
    })
});

Course.findOneAndUpdate = (query, update, options = {}) => ({
    select: () => ({
        lean: async () => {
            if (update.$push && update.$push['chapters.$.lessons']) {
                const ch = dbCourse.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                if (ch) ch.lessons.push(update.$push['chapters.$.lessons']);
            }
            if (update.$pull && update.$pull['chapters.$.lessons']) {
                const ch = dbCourse.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                if (ch) {
                    ch.lessons = ch.lessons.filter(
                        (l) => l.lessonId !== update.$pull['chapters.$.lessons'].lessonId
                    );
                }
            }
            if (update.$set) {
                if (options.arrayFilters) {
                    const chId = options.arrayFilters[0]['ch.chapterId'];
                    const lesId = options.arrayFilters[1]['les.lessonId'];
                    const ch = dbCourse.chapters.find((c) => c.chapterId === chId);
                    const les = ch?.lessons.find((l) => l.lessonId === lesId);
                    if (les) {
                        Object.entries(update.$set).forEach(([k, v]) => {
                            const field = k.split('.').pop();
                            les[field] = v;
                        });
                    }
                } else if (query['chapters.chapterId']) {
                    const ch = dbCourse.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                    if (ch) {
                        Object.entries(update.$set).forEach(([k, v]) => {
                            const field = k.split('.').pop();
                            ch[field] = v;
                        });
                    }
                }
            }
            return JSON.parse(JSON.stringify(dbCourse));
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

async function runDay8Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 8 ATOMIC CURRICULUM MUTATION SUITE           ');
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

    // A1: Ownership guard blocks other instructor (403)
    const a1 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters`,
        { title: 'Hijacked Chapter' },
        { authorization: `Bearer ${otherInstructorToken}` }
    );
    check('A1: Ownership Guard on Chapter Add (403)', a1.status === 403, `Status: ${a1.status}`);

    // A2: Add chapter atomically via $push (201)
    const a2 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters`,
        { title: 'Chapter 2: Components', summary: 'Build UI primitives' },
        { authorization: `Bearer ${instructorToken}` }
    );
    const createdChapterId = a2.body?.data?.chapter?.chapterId;
    check(
        'A2: POST /chapters ($push)',
        a2.status === 201 && a2.body?.data?.chapters?.length === 2 && Boolean(createdChapterId),
        `Status: ${a2.status} | Total Chapters: ${a2.body?.data?.chapters?.length} | Latency: ${a2.latencyMs}ms`
    );

    // A3: Update chapter title atomically via $set (200)
    const a3 = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/chapters/${createdChapterId}`,
        { title: 'Chapter 2: UI Primitives' },
        { authorization: `Bearer ${instructorToken}` }
    );
    check(
        'A3: PUT /chapters/:chapterId ($set)',
        a3.status === 200 && a3.body?.data?.chapter?.title === 'Chapter 2: UI Primitives',
        `Status: ${a3.status} | Title: "${a3.body?.data?.chapter?.title}"`
    );

    // A4: Add lesson atomically to chapter via $push (201)
    const a4 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${createdChapterId}/lessons`,
        {
            title: 'Button Accessibility',
            contentType: 'quiz',
            textContent: 'ARIA roles quiz',
            durationMinutes: 15,
            isFreePreview: false
        },
        { authorization: `Bearer ${instructorToken}` }
    );
    const createdLessonId = a4.body?.data?.lesson?.lessonId;
    check(
        'A4: POST /lessons ($push)',
        a4.status === 201 && Boolean(createdLessonId),
        `Status: ${a4.status} | Lesson: "${a4.body?.data?.lesson?.title}"`
    );

    // A5: Update nested lesson via arrayFilters $set WITHOUT corrupting sibling lesson
    const a5 = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/chapters/ch_1/lessons/les_1`,
        { title: 'Intro to Design Tokens (Updated)', durationMinutes: 14 },
        { authorization: `Bearer ${instructorToken}` }
    );
    const ch1 = a5.body?.data?.chapters?.find((c) => c.chapterId === 'ch_1');
    const les1 = ch1?.lessons?.find((l) => l.lessonId === 'les_1');
    const siblingLes2 = ch1?.lessons?.find((l) => l.lessonId === 'les_2');
    check(
        'A5: PUT /lessons/:lessonId ($set arrayFilters preserves siblings)',
        a5.status === 200 &&
            les1?.title === 'Intro to Design Tokens (Updated)' &&
            les1?.durationMinutes === 14 &&
            siblingLes2?.title === 'Sibling Lesson Untouched' &&
            siblingLes2?.textContent === 'Original sibling article content',
        `Status: ${a5.status} | Sibling Intact: "${siblingLes2?.title}"`
    );

    // A6: Delete lesson atomically via $pull without affecting sibling
    const a6 = await invokeRequest(
        'DELETE',
        `/api/courses/${COURSE_ID}/chapters/ch_1/lessons/les_1`,
        null,
        { authorization: `Bearer ${instructorToken}` }
    );
    const ch1AfterDelete = a6.body?.data?.chapters?.find((c) => c.chapterId === 'ch_1');
    check(
        'A6: DELETE /lessons/:lessonId ($pull preserves siblings)',
        a6.status === 200 &&
            ch1AfterDelete?.lessons?.length === 1 &&
            ch1AfterDelete?.lessons?.[0]?.lessonId === 'les_2',
        `Status: ${a6.status} | Remaining in ch_1: ${ch1AfterDelete?.lessons?.length}`
    );

    // A7: Delete chapter atomically via $pull
    const a7 = await invokeRequest(
        'DELETE',
        `/api/courses/${COURSE_ID}/chapters/${createdChapterId}`,
        null,
        { authorization: `Bearer ${instructorToken}` }
    );
    check(
        'A7: DELETE /chapters/:chapterId ($pull)',
        a7.status === 200 && a7.body?.data?.chapters?.length === 1,
        `Status: ${a7.status} | Remaining Chapters: ${a7.body?.data?.chapters?.length}`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay8Tests();
