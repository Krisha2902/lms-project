/**
 * Axlero LMS - Day 6 Course Meta Builder & Validation Test Suite
 * Verifies POST /api/courses validation, auto-slug creation, and GET /api/courses/instructor/:id.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day6_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000002');
const OTHER_INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000009');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000010');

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

Course.create = async (payload) => {
    const baseSlug = payload.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
    return {
        _id: COURSE_ID,
        ...payload,
        slug: `${baseSlug}-a1b2`,
        isPublished: false
    };
};

Course.findById = (id) => ({
    lean: async () =>
        id.toString() === COURSE_ID.toString()
            ? {
                  _id: COURSE_ID,
                  title: 'Modern Frontend Foundations',
                  slug: 'modern-frontend-foundations-a1b2',
                  instructorId: INSTRUCTOR_ID,
                  isPublished: false,
                  chapters: []
              }
            : null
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

async function runDay6Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 6 COURSE META BUILDER TEST SUITE             ');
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

    // C1: Short title rejected
    const c1 = await invokeRequest(
        'POST',
        '/api/courses',
        { title: 'JS', description: 'Learn modern JavaScript deeply.', category: 'Technology' },
        { authorization: `Bearer ${instructorToken}` }
    );
    check('C1: Short Title Validation (400)', c1.status === 400, `Status: ${c1.status} | Msg: "${c1.body?.message}"`);

    // C2: Negative price rejected
    const c2 = await invokeRequest(
        'POST',
        '/api/courses',
        { title: 'React Mastery', description: 'Build full stack apps cleanly.', category: 'Technology', price: -10 },
        { authorization: `Bearer ${instructorToken}` }
    );
    check('C2: Negative Price Guard (400)', c2.status === 400, `Status: ${c2.status} | Msg: "${c2.body?.message}"`);

    // C3: Invalid thumbnail URL rejected
    const c3 = await invokeRequest(
        'POST',
        '/api/courses',
        { title: 'React Mastery', description: 'Build full stack apps cleanly.', category: 'Technology', thumbnailUrl: 'not-a-url' },
        { authorization: `Bearer ${instructorToken}` }
    );
    check('C3: Invalid Thumbnail URL Guard (400)', c3.status === 400, `Status: ${c3.status} | Msg: "${c3.body?.message}"`);

    // C4: Valid Course Draft Created with Auto-Generated Slug
    const c4 = await invokeRequest(
        'POST',
        '/api/courses',
        {
            title: 'Modern Frontend Foundations',
            subtitle: 'Master React 19 & Tailwind CSS 4',
            description: 'Hands-on frontend engineering course with projects.',
            category: 'Technology',
            level: 'Beginner',
            language: 'English',
            price: 49,
            thumbnailUrl: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c'
        },
        { authorization: `Bearer ${instructorToken}` }
    );
    check(
        'C4: Draft Created + Unique Slug (201)',
        c4.status === 201 &&
            c4.body?.data?.course?.isPublished === false &&
            c4.body?.data?.course?.slug?.startsWith('modern-frontend-foundations-'),
        `Status: ${c4.status} | Slug: ${c4.body?.data?.course?.slug} | Latency: ${c4.latencyMs}ms`
    );

    // C5: Get Single Course by ID Ownership Check (403 for non-owner)
    const c5 = await invokeRequest('GET', `/api/courses/instructor/${COURSE_ID}`, null, {
        authorization: `Bearer ${otherInstructorToken}`
    });
    check('C5: Single Course Ownership Guard (403)', c5.status === 403, `Status: ${c5.status}`);

    // C6: Get Single Course by ID Success (200 for owner)
    const c6 = await invokeRequest('GET', `/api/courses/instructor/${COURSE_ID}`, null, {
        authorization: `Bearer ${instructorToken}`
    });
    check(
        'C6: Fetch Instructor Course By ID (200)',
        c6.status === 200 && c6.body?.data?.course?.title === 'Modern Frontend Foundations',
        `Status: ${c6.status} | Title: "${c6.body?.data?.course?.title}"`
    );

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================\n');

    if (passed !== total) {
        process.exit(1);
    }
}

runDay6Tests();
