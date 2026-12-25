/**
 * Axlero LMS - Day 22 Timestamped Private Notes & Export Test Suite
 * Verifies:
 * 1. Non-enrolled student blocked (403)
 * 2. Enrolled student creates timestamped markdown note (POST /api/notes/:courseId/lessons/:lessonId)
 * 3. Strict private note ownership: other student blocked from PUT/DELETE (403)
 * 4. Owner lists & edits notes (GET/PUT)
 * 5. Markdown export generates formatted study guide with [MM:SS] timestamps (< 200ms)
 * 6. Owner deletes note cleanly (DELETE /api/notes/:noteId)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day22_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const StudentNote = require('../models/StudentNote');
const app = require('../app');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001001');
const OTHER_STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001002');
const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000001003');
const COURSE_ID = new mongoose.Types.ObjectId('674500000000000000001060');

const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const otherToken = jwt.sign({ id: OTHER_STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const sampleCourse = {
    _id: COURSE_ID,
    title: 'React State & Middleware Mastery',
    slug: 'react-state-middleware-mastery',
    instructorId: INSTRUCTOR_ID,
    chapters: [
        {
            chapterId: 'ch_n_1',
            title: 'Core Patterns',
            order: 1,
            lessons: [
                {
                    lessonId: 'les_n_1',
                    title: 'Understanding Optimistic Rollbacks',
                    contentType: 'video',
                    durationMinutes: 14,
                    isFreePreview: false
                }
            ]
        }
    ]
};

const noteStore = [];

User.findById = (id) => {
    const idStr = id.toString();
    let user = null;
    if (idStr === STUDENT_ID.toString()) {
        user = { _id: STUDENT_ID, name: 'Alex Morgan', role: 'student', isActive: true };
    } else if (idStr === OTHER_STUDENT_ID.toString()) {
        user = { _id: OTHER_STUDENT_ID, name: 'Other Student', role: 'student', isActive: true };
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
            ? { _id: new mongoose.Types.ObjectId(), studentId: STUDENT_ID, courseId: COURSE_ID, status: 'active' }
            : null;
    return { lean: async () => found };
};

StudentNote.find = (query) => {
    const matches = noteStore.filter(
        (n) =>
            n.studentId.toString() === query.studentId.toString() &&
            n.courseId.toString() === query.courseId.toString() &&
            (!query.lessonId || n.lessonId === query.lessonId)
    );
    return {
        sort() {
            return {
                lean: async () =>
                    [...matches]
                        .sort((a, b) => (a.videoTimestamp || 0) - (b.videoTimestamp || 0))
                        .map((m) => JSON.parse(JSON.stringify(m)))
            };
        }
    };
};

StudentNote.findById = (id) => {
    const found = noteStore.find((n) => n._id.toString() === id.toString()) || null;
    return {
        lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null)
    };
};

StudentNote.create = async (doc) => {
    const created = { _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() };
    noteStore.push(created);
    return JSON.parse(JSON.stringify(created));
};

StudentNote.findByIdAndUpdate = (id, update) => ({
    lean: async () => {
        const target = noteStore.find((n) => n._id.toString() === id.toString());
        if (!target) return null;
        if (update?.$set) Object.assign(target, update.$set);
        return JSON.parse(JSON.stringify(target));
    }
});

StudentNote.findByIdAndDelete = async (id) => {
    const idx = noteStore.findIndex((n) => n._id.toString() === id.toString());
    if (idx === -1) return null;
    const [removed] = noteStore.splice(idx, 1);
    return removed;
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

async function runDay22Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 22 TIMESTAMPED PRIVATE NOTES & EXPORT SUITE  ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    const studentAuth = { authorization: `Bearer ${studentToken}` };
    const otherAuth = { authorization: `Bearer ${otherToken}` };

    // NT1: Non-enrolled student blocked (403)
    const unauthNote = await invokeRequest(
        'POST',
        `/api/notes/${COURSE_ID}/lessons/les_n_1`,
        { videoTimestamp: 60, noteContent: 'Should not save' },
        otherAuth
    );
    check('NT1: Non-enrolled student blocked from creating note (403)', unauthNote.status === 403, `Status: ${unauthNote.status}`);

    // NT2: Enrolled student saves timestamped markdown note (165s -> 02:45)
    const created = await invokeRequest(
        'POST',
        `/api/notes/${COURSE_ID}/lessons/les_n_1`,
        { videoTimestamp: 165, noteContent: '**Snapshot** previous progress before API call.' },
        studentAuth
    );
    const noteId = created.body?.data?.note?._id;
    check(
        'NT2: Enrolled student saves timestamped note at 165s (201)',
        created.status === 201 &&
            created.body?.data?.note?.videoTimestamp === 165 &&
            created.body?.data?.note?.lessonTitle === 'Understanding Optimistic Rollbacks',
        `NoteId: ${noteId} | Timestamp: ${created.body?.data?.note?.videoTimestamp}s`
    );

    // NT3: Privacy Guard blocks other user from editing or deleting private note (403)
    const hackEdit = await invokeRequest(
        'PUT',
        `/api/notes/${noteId}`,
        { noteContent: 'Tampered content' },
        otherAuth
    );
    const hackDelete = await invokeRequest('DELETE', `/api/notes/${noteId}`, null, otherAuth);
    check(
        'NT3: Private ownership blocks edits & deletes from other students (403)',
        hackEdit.status === 403 && hackDelete.status === 403,
        `Edit: ${hackEdit.status}, Delete: ${hackDelete.status}`
    );

    // NT4: Owner updates note & retrieves filtered lesson notes
    const editOk = await invokeRequest(
        'PUT',
        `/api/notes/${noteId}`,
        { noteContent: '**Snapshot** previous progress and roll back cleanly on API error.' },
        studentAuth
    );
    const listNotes = await invokeRequest(
        'GET',
        `/api/notes/${COURSE_ID}?lessonId=les_n_1`,
        null,
        studentAuth
    );
    check(
        'NT4: Owner updates note & retrieves lesson notes (200)',
        editOk.status === 200 &&
            listNotes.status === 200 &&
            listNotes.body?.data?.count === 1 &&
            listNotes.body?.data?.notes?.[0]?.noteContent.includes('roll back cleanly'),
        `Count: ${listNotes.body?.data?.count}`
    );

    // NT5: Export Markdown includes formatted heading, [02:45] timestamp, & .md filename (< 200ms)
    const exportRes = await invokeRequest(
        'GET',
        `/api/notes/${COURSE_ID}/export`,
        null,
        studentAuth
    );
    check(
        'NT5: GET /api/notes/:courseId/export outputs structured Markdown (< 200ms)',
        exportRes.status === 200 &&
            exportRes.body?.data?.filename === 'react-state-middleware-mastery-notes.md' &&
            exportRes.body?.data?.markdown?.includes('# Study Notes: React State & Middleware Mastery') &&
            exportRes.body?.data?.markdown?.includes('[02:45]') &&
            exportRes.latencyMs < 200,
        `Filename: ${exportRes.body?.data?.filename} | Latency: ${exportRes.latencyMs}ms`
    );

    // NT6: Owner deletes note cleanly
    const delOk = await invokeRequest('DELETE', `/api/notes/${noteId}`, null, studentAuth);
    const listAfterDel = await invokeRequest('GET', `/api/notes/${COURSE_ID}`, null, studentAuth);
    check(
        'NT6: Owner deletes note cleanly (200 -> 0 remaining)',
        delOk.status === 200 && listAfterDel.body?.data?.count === 0,
        `Remaining: ${listAfterDel.body?.data?.count}`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay22Tests().catch((err) => {
    console.error('Fatal Day 22 suite error:', err);
    process.exit(1);
});
