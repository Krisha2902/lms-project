/**
 * Axlero LMS - Day 13 Secure Asset Delivery Engine Test Suite
 * Verifies:
 * 1. Public course details (/api/courses/:slug) redacts raw videoUrl & textContent for locked lessons
 * 2. Content gate (/api/courses/:courseId/lessons/:lessonId/content) never leaks raw videoUrl and issues signed playback tokens
 * 3. Stream resolver (/api/courses/:courseId/lessons/:lessonId/stream) enforces signature, expiry, and lesson scope
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day13_suite';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000101');
const OUTSIDER_ID = new mongoose.Types.ObjectId('674500000000000000000102');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000000103');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000160');
const OTHER_COURSE_ID = new mongoose.Types.ObjectId('674500000000000000000161');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const outsiderToken = jwt.sign({ id: OUTSIDER_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const SECRET_VIDEO_MP4 = 'https://cdn.example.com/private/lesson-2-vault.mp4';
const PREVIEW_VIDEO_MP4 = 'https://cdn.example.com/public/lesson-1-preview.mp4';
const EMBED_YOUTUBE_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

const sampleCourse = {
    _id: COURSE_ID,
    title: 'Secure Asset Architecture',
    slug: 'secure-asset-architecture',
    subtitle: 'Signed streams & access gates',
    instructorId: { _id: INSTRUCTOR_ID, name: 'Dr. Reed', email: 'reed@luma.edu', avatar: '' },
    isPublished: true,
    chapters: [
        {
            chapterId: 'ch_sec_1',
            title: 'Access Control Basics',
            order: 1,
            lessons: [
                {
                    lessonId: 'les_preview',
                    title: 'Free Preview Intro',
                    contentType: 'video',
                    videoUrl: PREVIEW_VIDEO_MP4,
                    textContent: 'Free preview summary',
                    durationMinutes: 5,
                    isFreePreview: true,
                    order: 1
                },
                {
                    lessonId: 'les_locked_mp4',
                    title: 'Protected Direct Stream',
                    contentType: 'video',
                    videoUrl: SECRET_VIDEO_MP4,
                    textContent: 'Secret architecture notes',
                    durationMinutes: 12,
                    isFreePreview: false,
                    order: 2
                },
                {
                    lessonId: 'les_locked_embed',
                    title: 'Protected Embed Video',
                    contentType: 'video',
                    videoUrl: EMBED_YOUTUBE_URL,
                    textContent: 'Embed notes',
                    durationMinutes: 8,
                    isFreePreview: false,
                    order: 3
                }
            ]
        }
    ]
};

// In-memory Mongoose stubs
User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_ID.toString()) {
        user = { _id: STUDENT_ID, name: 'Enrolled Alex', role: 'student', isActive: true };
    } else if (idStr === OUTSIDER_ID.toString()) {
        user = { _id: OUTSIDER_ID, name: 'Unenrolled Guest', role: 'student', isActive: true };
    }
    return {
        select() {
            return this;
        },
        lean: async () => user
    };
};

Course.findOne = (query) => {
    const match = query?.slug === sampleCourse.slug ? sampleCourse : null;
    return {
        populate() {
            return this;
        },
        lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null)
    };
};

Course.findById = (id) => {
    const match =
        id.toString() === COURSE_ID.toString()
            ? { ...sampleCourse, instructorId: INSTRUCTOR_ID }
            : null;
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
            ? {
                  _id: new mongoose.Types.ObjectId(),
                  studentId: STUDENT_ID,
                  courseId: COURSE_ID,
                  status: 'active'
              }
            : null;
    return {
        lean: async () => found
    };
};

function invokeRequest(method, url, headers = {}) {
    return new Promise((resolve) => {
        const start = performance.now();
        const req = new http.IncomingMessage();
        req.method = method;
        req.url = url;
        req.headers = { 'content-type': 'application/json', ...headers };

        let statusCode = 200;
        const resHeaders = {};
        const res = {
            setHeader(name, value) {
                resHeaders[String(name).toLowerCase()] = value;
            },
            getHeader(name) {
                return resHeaders[String(name).toLowerCase()];
            },
            status(code) {
                statusCode = code;
                return this;
            },
            redirect(codeOrUrl, maybeUrl) {
                const code = typeof codeOrUrl === 'number' ? codeOrUrl : 302;
                const location = typeof codeOrUrl === 'string' ? codeOrUrl : maybeUrl;
                resHeaders.location = location;
                resolve({
                    status: code,
                    headers: resHeaders,
                    body: null,
                    raw: '',
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            json(data) {
                const raw = JSON.stringify(data);
                resolve({
                    status: statusCode,
                    headers: resHeaders,
                    body: data,
                    raw,
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            send(data) {
                const raw = typeof data === 'string' ? data : JSON.stringify(data);
                resolve({
                    status: statusCode,
                    headers: resHeaders,
                    body: data,
                    raw,
                    latencyMs: Math.round(performance.now() - start)
                });
            },
            end() {
                resolve({
                    status: statusCode,
                    headers: resHeaders,
                    body: null,
                    raw: '',
                    latencyMs: Math.round(performance.now() - start)
                });
            }
        };

        app.handle(req, res);
    });
}

async function runDay13Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 13 SECURE ASSET DELIVERY ENGINE SUITE        ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    // S1: Public course slug redacts locked videoUrl & textContent, leaves free preview accessible
    const s1 = await invokeRequest('GET', `/api/courses/${sampleCourse.slug}`);
    const slugLessons = s1.body?.data?.course?.chapters?.[0]?.lessons || [];
    const slugPreview = slugLessons.find((l) => l.lessonId === 'les_preview');
    const slugLocked = slugLessons.find((l) => l.lessonId === 'les_locked_mp4');
    check(
        'S1: Public GET /api/courses/:slug redacts locked assets & keeps free preview open',
        s1.status === 200 &&
            slugPreview?.videoUrl === PREVIEW_VIDEO_MP4 &&
            slugPreview?.isLocked === false &&
            slugLocked?.videoUrl === null &&
            slugLocked?.textContent === null &&
            slugLocked?.isLocked === true &&
            !s1.raw.includes(SECRET_VIDEO_MP4),
        `Status: ${s1.status} | locked.videoUrl=${slugLocked?.videoUrl}`
    );

    // S2: Non-enrolled student blocked (403) on locked lesson content
    const s2 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_mp4/content`,
        { authorization: `Bearer ${outsiderToken}` }
    );
    check(
        'S2: Non-enrolled student blocked on locked lesson (403)',
        s2.status === 403 && !s2.raw.includes(SECRET_VIDEO_MP4),
        `Status: ${s2.status}`
    );

    // S3: Enrolled student gets signed playback token & NO raw videoUrl in /content response
    const s3 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_mp4/content`,
        { authorization: `Bearer ${studentToken}` }
    );
    const playback = s3.body?.data?.lesson?.playback;
    check(
        'S3: Enrolled student receives signedToken & redacted raw videoUrl',
        s3.status === 200 &&
            s3.body?.data?.accessGrantedVia === 'active_enrollment' &&
            s3.body?.data?.lesson?.videoUrl === null &&
            s3.body?.data?.lesson?.assetProtected === true &&
            Boolean(playback?.signedToken) &&
            Boolean(playback?.expiresAt) &&
            playback?.isEmbed === false &&
            playback?.streamUrl?.includes(`/api/courses/${COURSE_ID}/lessons/les_locked_mp4/stream?token=`) &&
            !s3.raw.includes(SECRET_VIDEO_MP4),
        `Status: ${s3.status} | TokenType: ${playback?.tokenType} | Latency: ${s3.latencyMs}ms`
    );

    // S4: Unauthenticated guest gets signed stream on isFreePreview lesson without raw URL leak
    const s4 = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_preview/content`
    );
    check(
        'S4: Guest free preview issues signedToken without leaking raw URL',
        s4.status === 200 &&
            s4.body?.data?.accessGrantedVia === 'free_preview' &&
            s4.body?.data?.lesson?.videoUrl === null &&
            Boolean(s4.body?.data?.lesson?.playback?.signedToken) &&
            !s4.raw.includes(PREVIEW_VIDEO_MP4),
        `Status: ${s4.status}`
    );

    // S5: Valid signed token streams via 302 redirect & no-store headers
    const streamRes = await invokeRequest('GET', playback.streamUrl);
    check(
        'S5: Stream endpoint redirects (302) for valid signed token',
        streamRes.status === 302 &&
            streamRes.headers.location === SECRET_VIDEO_MP4 &&
            String(streamRes.headers['cache-control'] || '').includes('no-store'),
        `Status: ${streamRes.status} | Location: ${streamRes.headers.location}`
    );

    // S6: Tampered or missing stream token rejected with 401
    const missingTok = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_mp4/stream`
    );
    const tamperedTok = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_mp4/stream?token=${encodeURIComponent(
            playback.signedToken + 'tamper'
        )}`
    );
    check(
        'S6: Missing or tampered stream token rejected (401)',
        missingTok.status === 401 && tamperedTok.status === 401,
        `missing=${missingTok.status}, tampered=${tamperedTok.status}`
    );

    // S7: Expired stream token rejected with 401
    const expiredToken = jwt.sign(
        {
            purpose: 'lesson_asset',
            courseId: COURSE_ID.toString(),
            lessonId: 'les_locked_mp4',
            userId: STUDENT_ID.toString(),
            accessType: 'active_enrollment',
            exp: Math.floor(Date.now() / 1000) - 60
        },
        process.env.JWT_SECRET
    );
    const expiredRes = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_mp4/stream?token=${encodeURIComponent(expiredToken)}`
    );
    check(
        'S7: Expired stream token rejected (401)',
        expiredRes.status === 401,
        `Status: ${expiredRes.status}`
    );

    // S8: Token scoped to another lesson or course rejected with 403
    const wrongLessonRes = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_embed/stream?token=${encodeURIComponent(
            playback.signedToken
        )}`
    );
    const wrongCourseRes = await invokeRequest(
        'GET',
        `/api/courses/${OTHER_COURSE_ID}/lessons/les_locked_mp4/stream?token=${encodeURIComponent(
            playback.signedToken
        )}`
    );
    check(
        'S8: Cross-lesson / cross-course token reuse rejected (403)',
        wrongLessonRes.status === 403 && wrongCourseRes.status === 403,
        `wrongLesson=${wrongLessonRes.status}, wrongCourse=${wrongCourseRes.status}`
    );

    // S9: Embed YouTube lesson resolves cleanly via ?resolve=1
    const embedContent = await invokeRequest(
        'GET',
        `/api/courses/${COURSE_ID}/lessons/les_locked_embed/content`,
        { authorization: `Bearer ${studentToken}` }
    );
    const embedPlayback = embedContent.body?.data?.lesson?.playback;
    const resolvedEmbed = await invokeRequest(
        'GET',
        `${embedPlayback.streamUrl}&resolve=1`
    );
    check(
        'S9: YouTube lesson flagged isEmbed=true & resolves iframe URL via ?resolve=1',
        embedContent.status === 200 &&
            embedPlayback?.isEmbed === true &&
            !embedContent.raw.includes(EMBED_YOUTUBE_URL) &&
            resolvedEmbed.status === 200 &&
            resolvedEmbed.body?.data?.streamSource === 'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
        `Status: ${resolvedEmbed.status} | Resolved: ${resolvedEmbed.body?.data?.streamSource}`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay13Tests().catch((err) => {
    console.error('Fatal Day 13 suite error:', err);
    process.exit(1);
});
