/**
 * Axlero LMS - Day 10 Phase 2 Full-Cycle QA & Hardening Test Suite
 * End-to-End Instructor Flow: Course Create -> Validation Guards -> Chapters Add -> Lessons Attach -> Publish -> Analytics.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day10_qa';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000050');
const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

User.findById = (id) =>
    id.toString() === INSTRUCTOR_ID.toString()
        ? { _id: INSTRUCTOR_ID, name: 'Elena Rostova', role: 'instructor', isActive: true }
        : null;

// Stateful in-memory course store simulating MongoDB across the full Phase 2 lifecycle
let storedCourse = null;

Course.create = async (payload) => {
    const baseSlug = payload.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
    storedCourse = {
        _id: COURSE_ID,
        ...payload,
        slug: `${baseSlug}-qa01`,
        isPublished: false,
        chapters: []
    };
    return JSON.parse(JSON.stringify(storedCourse));
};

Course.find = () => ({
    select: () => ({
        sort: () => ({
            lean: async () => (storedCourse ? [JSON.parse(JSON.stringify(storedCourse))] : [])
        })
    })
});

Course.findById = (id) => ({
    select: () => {
        const resObj =
            storedCourse && id.toString() === storedCourse._id.toString()
                ? JSON.parse(JSON.stringify(storedCourse))
                : null;
        return {
            lean: async () => resObj,
            then: (resolve) => resolve(resObj)
        };
    },
    lean: async () =>
        storedCourse && id.toString() === storedCourse._id.toString()
            ? JSON.parse(JSON.stringify(storedCourse))
            : null
});

Course.findByIdAndUpdate = (id, update) => ({
    select: () => ({
        lean: async () => {
            if (!storedCourse || id.toString() !== storedCourse._id.toString()) return null;
            if (update.$push && update.$push.chapters) {
                storedCourse.chapters.push(update.$push.chapters);
            }
            if (update.$set && update.$set.isPublished !== undefined) {
                storedCourse.isPublished = update.$set.isPublished;
            }
            if (update.$set && update.$set.chapters) {
                storedCourse.chapters = update.$set.chapters;
            }
            return JSON.parse(JSON.stringify(storedCourse));
        }
    })
});

Course.findOneAndUpdate = (query, update) => ({
    select: () => ({
        lean: async () => {
            if (!storedCourse) return null;
            if (update.$push && update.$push['chapters.$.lessons']) {
                const ch = storedCourse.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                if (ch) ch.lessons.push(update.$push['chapters.$.lessons']);
            }
            return JSON.parse(JSON.stringify(storedCourse));
        }
    })
});

Enrollment.aggregate = async () => [];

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

async function runDay10QASuite() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 10 PHASE 2 FULL-CYCLE QA & HARDENING SUITE   ');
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

    const authHeader = { authorization: `Bearer ${instructorToken}` };

    // Q1: Create Course Draft
    const q1 = await invokeRequest(
        'POST',
        '/api/courses',
        {
            title: 'Full-Stack LMS Engineering',
            subtitle: 'Build scalable education platforms',
            description: 'Complete end-to-end architecture, curriculum design, and state machines.',
            category: 'Technology',
            level: 'Intermediate',
            price: 79
        },
        authHeader
    );
    check(
        'Q1: Create Course Draft (201)',
        q1.status === 201 && q1.body?.data?.course?.isPublished === false,
        `Status: ${q1.status} | Slug: ${q1.body?.data?.course?.slug}`
    );

    // Q2: Publish Readiness Guard prevents publishing empty course (0 chapters/lessons)
    const q2 = await invokeRequest('PUT', `/api/courses/${COURSE_ID}/publish`, null, authHeader);
    check(
        'Q2: Empty Course Publish Blocked (400)',
        q2.status === 400,
        `Status: ${q2.status} | Msg: "${q2.body?.message}"`
    );

    // Q3: Prevent empty chapter title
    const q3 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters`,
        { title: '   ' },
        authHeader
    );
    check(
        'Q3: Whitespace Chapter Title Rejected (400)',
        q3.status === 400,
        `Status: ${q3.status} | Msg: "${q3.body?.message}"`
    );

    // Q4: Add valid Chapter 1
    const q4 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters`,
        { title: 'Chapter 1: System Architecture', summary: 'Core setup' },
        authHeader
    );
    const ch1Id = q4.body?.data?.chapter?.chapterId;
    check('Q4: Chapter 1 Added (201)', q4.status === 201 && Boolean(ch1Id), `Chapter ID: ${ch1Id}`);

    // Q5: Prevent empty lesson title & invalid video URL
    const q5a = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${ch1Id}/lessons`,
        { title: '   ', contentType: 'video' },
        authHeader
    );
    const q5b = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${ch1Id}/lessons`,
        { title: 'Intro Video', contentType: 'video', videoUrl: 'ftp://bad-url' },
        authHeader
    );
    const q5c = await invokeRequest(
        'PUT',
        `/api/courses/${COURSE_ID}/curriculum/reorder`,
        { chapters: [{ chapterId: ch1Id, title: '   ', lessons: [] }] },
        authHeader
    );
    check(
        'Q5: Empty Lesson, Invalid Video URL & Empty Reorder Blocked (400)',
        q5a.status === 400 && q5b.status === 400 && q5c.status === 400,
        `Statuses: ${q5a.status}, ${q5b.status}, ${q5c.status}`
    );

    // Q6: Attach Video + Article + Quiz lessons
    const l1 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${ch1Id}/lessons`,
        {
            title: 'Architecture Walkthrough',
            contentType: 'video',
            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
            durationMinutes: 12,
            isFreePreview: true
        },
        authHeader
    );
    const l2 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${ch1Id}/lessons`,
        {
            title: 'Schema Cheat Sheet',
            contentType: 'article',
            textContent: 'Key MongoDB indexing patterns.',
            durationMinutes: 6
        },
        authHeader
    );
    const l3 = await invokeRequest(
        'POST',
        `/api/courses/${COURSE_ID}/chapters/${ch1Id}/lessons`,
        {
            title: 'Module 1 Quiz',
            contentType: 'quiz',
            textContent: 'Passing score 80%',
            durationMinutes: 10
        },
        authHeader
    );
    check(
        'Q6: Attach Video, Article & Quiz Lessons (201)',
        l1.status === 201 && l2.status === 201 && l3.status === 201 && storedCourse.chapters[0].lessons.length === 3,
        `Attached 3 lessons cleanly`
    );

    // Q7: Publish course now succeeds (200)
    const q7 = await invokeRequest('PUT', `/api/courses/${COURSE_ID}/publish`, null, authHeader);
    check(
        'Q7: Course Published After Adding Content (200)',
        q7.status === 200 && q7.body?.data?.course?.isPublished === true,
        `Status: ${q7.status} | isPublished: ${q7.body?.data?.course?.isPublished}`
    );

    // Q8: Verify Dashboard & Analytics reflect published course
    const q8a = await invokeRequest('GET', '/api/courses/instructor/my-courses', null, authHeader);
    const q8b = await invokeRequest('GET', '/api/analytics/instructor/courses', null, authHeader);
    check(
        'Q8: Dashboard & Analytics Reflect Published Course (200)',
        q8a.status === 200 &&
            q8a.body?.data?.stats?.publishedCourses === 1 &&
            q8b.status === 200 &&
            q8b.body?.data?.courses?.[0]?.lessonBreakdown?.length === 3,
        `Published: ${q8a.body?.data?.stats?.publishedCourses} | Analytics Lessons: ${q8b.body?.data?.courses?.[0]?.lessonBreakdown?.length}`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay10QASuite();
