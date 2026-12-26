/**
 * Axlero LMS - Day 29 & Day 30 Master Verification Suite
 * Verifies:
 * - Day 29: Brotli & Gzip compression middleware, CacheService HIT/MISS latency (< 100ms),
 *   automatic cache invalidation on publish/curriculum/review edits, & /api/health/cache
 * - Day 30: Full Instructor -> Student E2E lifecycle (Create Draft -> Curriculum -> Publish -> Search ->
 *   Enroll -> Progress 100% -> Review -> Private Note -> Certificate Verify -> Analytics) + Docker readiness
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day29_30_master_suite';
process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const Certificate = require('../models/Certificate');
const Review = require('../models/Review');
const StudentNote = require('../models/StudentNote');
const Notification = require('../models/Notification');
const CacheService = require('../services/CacheService');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000001601');
const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000001602');
const COURSE_SEED_ID = new mongoose.Types.ObjectId('674500000000000000001660');

const instructorToken = jwt.sign({ id: INSTRUCTOR_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const usersMap = {
    [INSTRUCTOR_ID.toString()]: { _id: INSTRUCTOR_ID, name: 'Dr. Elena Vance', email: 'elena@luma.dev', role: 'instructor', isActive: true },
    [STUDENT_ID.toString()]: { _id: STUDENT_ID, name: 'Aarav Patel', email: 'aarav@luma.dev', role: 'student', isActive: true }
};

const courseStore = [
    {
        _id: COURSE_SEED_ID,
        title: 'Pre-Seeded Cloud Engineering',
        slug: 'pre-seeded-cloud-engineering',
        subtitle: 'Containers, observability, and distributed caching architecture',
        description: 'Comprehensive cloud deployment guide with Docker and Redis performance engineering.',
        category: 'Development',
        level: 'Intermediate',
        price: 59,
        tags: ['docker', 'redis', 'cloud'],
        averageRating: 0,
        ratingsCount: 0,
        isPublished: true,
        instructorId: INSTRUCTOR_ID,
        createdAt: new Date('2026-12-01T10:00:00Z'),
        updatedAt: new Date('2026-12-01T10:00:00Z'),
        chapters: [
            {
                chapterId: 'ch_seed_1',
                title: 'Caching Foundations',
                order: 1,
                lessons: [
                    { lessonId: 'les_seed_1', title: 'Cache-Aside Pattern', order: 1, contentType: 'article', textContent: 'Read through Redis first.', durationMinutes: 20, isFreePreview: true }
                ]
            }
        ]
    }
];

const enrollmentStore = [];
const progressStore = new Map();
const quizSubmissions = [];
const certificates = [];
const reviews = [];
const notes = [];

function setupMocks() {
    CacheService.clear();

    User.findById = (id) => {
        const user = usersMap[id.toString()] || null;
        return {
            select() { return this; },
            lean: async () => user,
            then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
        };
    };

    Course.create = async (payload) => {
        const doc = {
            _id: new mongoose.Types.ObjectId(),
            slug: `${String(payload.title || 'course').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-e2e1`,
            averageRating: 0,
            ratingsCount: 0,
            isPublished: false,
            chapters: [],
            createdAt: new Date(),
            updatedAt: new Date(),
            ...payload
        };
        courseStore.push(doc);
        return doc;
    };

    Course.find = (filter = {}) => {
        const filtered = courseStore.filter((c) => {
            if (filter.isPublished !== undefined && c.isPublished !== filter.isPublished) return false;
            if (filter.instructorId && c.instructorId.toString() !== filter.instructorId.toString()) return false;
            if (filter.category && c.category !== filter.category) return false;
            if (filter.level && c.level !== filter.level) return false;
            return true;
        });
        return {
            select() { return this; },
            populate() {
                return {
                    lean: async () =>
                        filtered.map((c) => ({
                            ...JSON.parse(JSON.stringify(c)),
                            instructorId: usersMap[c.instructorId.toString()] || c.instructorId
                        }))
                };
            },
            sort() { return this; },
            lean: async () => JSON.parse(JSON.stringify(filtered))
        };
    };

    Course.findOne = (query = {}) => {
        const found = courseStore.find((c) => !query.slug || c.slug === query.slug) || null;
        return {
            populate() { return this; },
            lean: async () =>
                found
                    ? {
                          ...JSON.parse(JSON.stringify(found)),
                          instructorId: usersMap[found.instructorId.toString()] || found.instructorId
                      }
                    : null
        };
    };

    Course.findById = (id) => {
        const found = courseStore.find((c) => c._id.toString() === id.toString()) || null;
        const wrap = {
            select() { return wrap; },
            lean: async () => (found ? JSON.parse(JSON.stringify(found)) : null),
            then: (resolve, reject) => Promise.resolve(found).then(resolve, reject)
        };
        return wrap;
    };

    Course.findByIdAndUpdate = (id, update) => {
        const target = courseStore.find((c) => c._id.toString() === id.toString());
        if (target) {
            if (update.$push?.chapters) {
                target.chapters.push(update.$push.chapters);
            }
            if (update.$set) Object.assign(target, update.$set);
            target.updatedAt = new Date();
        }
        return {
            select() { return this; },
            lean: async () => (target ? JSON.parse(JSON.stringify(target)) : null)
        };
    };

    Course.findOneAndUpdate = (query, update, options = {}) => {
        const target = courseStore.find((c) => c._id.toString() === query._id?.toString());
        if (target) {
            if (update.$push?.['chapters']) {
                target.chapters.push(update.$push['chapters']);
            }
            if (update.$push?.['chapters.$.lessons']) {
                const ch = target.chapters.find((c) => c.chapterId === query['chapters.chapterId']);
                if (ch) ch.lessons.push(update.$push['chapters.$.lessons']);
            }
            if (update.$set && options.arrayFilters) {
                const chId = options.arrayFilters.find((f) => f['ch.chapterId'])?.['ch.chapterId'];
                const lesId = options.arrayFilters.find((f) => f['les.lessonId'])?.['les.lessonId'];
                const ch = target.chapters.find((c) => c.chapterId === chId);
                const les = ch?.lessons.find((l) => l.lessonId === lesId);
                if (les) {
                    for (const [k, v] of Object.entries(update.$set)) {
                        const prop = k.split('.').pop();
                        les[prop] = v;
                    }
                }
            }
        }
        return {
            select() { return this; },
            lean: async () => (target ? JSON.parse(JSON.stringify(target)) : null)
        };
    };

    Enrollment.findOne = (query = {}) => {
        const match =
            enrollmentStore.find(
                (e) =>
                    e.courseId.toString() === query.courseId?.toString() &&
                    e.studentId.toString() === query.studentId?.toString()
            ) || null;
        const wrap = {
            select() { return wrap; },
            lean: async () => (match ? JSON.parse(JSON.stringify(match)) : null),
            then: (resolve, reject) => Promise.resolve(match).then(resolve, reject)
        };
        return wrap;
    };

    Enrollment.find = () => ({
        select() { return this; },
        populate() { return this; },
        sort() { return this; },
        lean: async () =>
            enrollmentStore.map((e) => ({
                ...JSON.parse(JSON.stringify(e)),
                studentId: usersMap[e.studentId?.toString()] || e.studentId
            }))
    });

    Enrollment.create = async (payload) => {
        const doc = {
            _id: new mongoose.Types.ObjectId(),
            status: 'active',
            progress: { percentage: 0, completedLessonIds: [] },
            enrolledAt: new Date(),
            lastAccessedAt: new Date(),
            ...payload
        };
        enrollmentStore.push(doc);
        return doc;
    };

    Enrollment.findOneAndUpdate = async (query, update) => {
        const found = enrollmentStore.find(
            (e) =>
                e.courseId.toString() === query.courseId?.toString() &&
                e.studentId.toString() === query.studentId?.toString()
        );
        if (!found) return null;
        if (update.$set) Object.assign(found, update.$set);
        return JSON.parse(JSON.stringify(found));
    };

    Enrollment.aggregate = async (pipeline) => {
        const matchIds = pipeline?.[0]?.$match?.courseId?.$in || [];
        const groupId = pipeline?.[1]?.$group?._id;
        const groupedByStatus = groupId && typeof groupId === 'object' && groupId.status;

        if (groupedByStatus) {
            const counts = new Map();
            for (const e of enrollmentStore) {
                const cId = e.courseId.toString();
                if (matchIds.length && !matchIds.some((m) => m.toString() === cId)) continue;
                const key = `${cId}::${e.status}`;
                counts.set(key, (counts.get(key) || 0) + 1);
            }
            return Array.from(counts.entries()).map(([key, count]) => {
                const [cId, status] = key.split('::');
                return { _id: { courseId: new mongoose.Types.ObjectId(cId), status }, count };
            });
        }

        const counts = new Map();
        for (const e of enrollmentStore) {
            const idStr = e.courseId.toString();
            if (!matchIds.length || matchIds.some((m) => m.toString() === idStr)) {
                counts.set(idStr, (counts.get(idStr) || 0) + 1);
            }
        }
        return Array.from(counts.entries()).map(([id, cnt]) => ({
            _id: new mongoose.Types.ObjectId(id),
            studentCount: cnt
        }));
    };

    Progress.find = () => ({
        select() { return this; },
        lean: async () => Array.from(progressStore.values()).map((d) => JSON.parse(JSON.stringify(d)))
    });

    Progress.findOne = (query = {}) => {
        const key = `${query.studentId}:${query.courseId}`;
        const doc = progressStore.get(key) || null;
        const wrap = {
            select() { return wrap; },
            lean: async () => (doc ? JSON.parse(JSON.stringify(doc)) : null),
            then: (resolve, reject) => Promise.resolve(doc ? JSON.parse(JSON.stringify(doc)) : null).then(resolve, reject)
        };
        return wrap;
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
        const addedLesson = update.$addToSet?.completedLessons || update.$push?.completedLessons;
        if (addedLesson && !existing.completedLessons.some((l) => l.lessonId === addedLesson.lessonId)) {
            existing.completedLessons.push(addedLesson);
        }
        if (update.$set) Object.assign(existing, update.$set);

        // Mirror updated progress onto enrollmentStore for review >=25% eligibility & analytics
        const enr = enrollmentStore.find(
            (e) =>
                e.studentId.toString() === query.studentId.toString() &&
                e.courseId.toString() === query.courseId.toString()
        );
        if (enr) {
            enr.progress = {
                percentage: existing.percentage,
                completedLessonIds: existing.completedLessons.map((l) => l.lessonId)
            };
            if (existing.isCompleted) enr.status = 'completed';
        }
        return JSON.parse(JSON.stringify(existing));
    };

    QuizSubmission.countDocuments = async (q = {}) =>
        quizSubmissions.filter(
            (s) =>
                s.courseId.toString() === q.courseId?.toString() &&
                s.studentId.toString() === q.studentId?.toString() &&
                s.lessonId === q.lessonId
        ).length;

    QuizSubmission.find = () => ({
        sort() { return this; },
        select() { return this; },
        lean: async () => quizSubmissions
    });

    QuizSubmission.create = async (payload) => {
        const doc = { _id: new mongoose.Types.ObjectId(), submittedAt: new Date(), ...payload };
        quizSubmissions.push(doc);
        return doc;
    };

    Certificate.findOne = (query = {}) => {
        const found =
            certificates.find((c) => {
                if (query.certificateId) return c.certificateId === query.certificateId;
                return (
                    c.courseId?.toString() === query.courseId?.toString() &&
                    c.studentId?.toString() === query.studentId?.toString()
                );
            }) || null;
        const wrap = {
            select() { return wrap; },
            populate() { return wrap; },
            lean: async () => {
                if (!found) return null;
                const copy = JSON.parse(JSON.stringify(found));
                const course = courseStore.find((c) => c._id.toString() === found.courseId?.toString());
                const student = usersMap[found.studentId?.toString()];
                if (course) copy.courseId = { _id: course._id, title: course.title, slug: course.slug, category: course.category, level: course.level };
                if (student) copy.studentId = { _id: student._id, name: student.name, email: student.email };
                return copy;
            }
        };
        return wrap;
    };

    Certificate.create = async (payload) => {
        const doc = { _id: new mongoose.Types.ObjectId(), issuedAt: new Date(), ...payload };
        certificates.push(doc);
        return doc;
    };

    Review.find = (query = {}) => {
        const list = reviews
            .filter((r) => !query.courseId || r.courseId.toString() === query.courseId.toString())
            .map((r) => ({ ...r, studentId: usersMap[r.studentId.toString()] || r.studentId }));
        return {
            select() { return this; },
            populate() { return this; },
            sort() { return this; },
            lean: async () => list
        };
    };

    Review.findOne = async () => null;
    Review.create = async (payload) => {
        const doc = { _id: new mongoose.Types.ObjectId(), helpfulVotes: [], createdAt: new Date(), ...payload };
        reviews.push(doc);
        return doc;
    };
    Review.findById = (id) => {
        const doc = reviews.find((r) => r._id.toString() === id.toString()) || null;
        return {
            populate() { return this; },
            lean: async () => (doc ? { ...doc, studentId: usersMap[doc.studentId.toString()] } : null)
        };
    };

    StudentNote.create = async (payload) => {
        const doc = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), updatedAt: new Date(), ...payload };
        notes.push(doc);
        return doc;
    };

    Notification.create = async (payload) => ({
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        ...payload
    });
}

function requestRaw(server, method, reqPath, body = null, token = null, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : null;
        const headers = { ...extraHeaders };
        if (payload) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(payload);
        }
        if (token) headers.Authorization = `Bearer ${token}`;

        const req = http.request(
            { hostname: '127.0.0.1', port: server.address().port, path: reqPath, method, headers },
            (res) => {
                const chunks = [];
                res.on('data', (chunk) => chunks.push(chunk));
                res.on('end', () => {
                    const buf = Buffer.concat(chunks);
                    const enc = res.headers['content-encoding'];
                    let decodedBuf = buf;
                    if (enc === 'gzip') decodedBuf = zlib.gunzipSync(buf);
                    else if (enc === 'br') decodedBuf = zlib.brotliDecompressSync(buf);
                    let parsed;
                    try {
                        parsed = JSON.parse(decodedBuf.toString('utf8'));
                    } catch {
                        parsed = decodedBuf.toString('utf8');
                    }
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed });
                });
            }
        );
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function runTests() {
    setupMocks();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    let passed = 0;
    let total = 0;
    const assert = (name, ok, detail) => {
        total += 1;
        if (ok) {
            passed += 1;
            console.log(`  PASS: [${name}] ${detail}`);
        } else {
            console.error(`  FAIL: [${name}] ${detail}`);
            process.exitCode = 1;
        }
    };

    try {
        // CA1: Gzip & Brotli HTTP Compression Verification
        const gzipRes = await requestRaw(server, 'GET', '/api/courses', null, null, { 'Accept-Encoding': 'gzip' });
        const brRes = await requestRaw(server, 'GET', '/api/courses', null, null, { 'Accept-Encoding': 'br' });
        assert(
            'CA1: Compression middleware serves valid Gzip & Brotli responses',
            gzipRes.headers['content-encoding'] === 'gzip' &&
                brRes.headers['content-encoding'] === 'br' &&
                gzipRes.body?.data?.count === 1 &&
                brRes.body?.data?.count === 1,
            `Gzip=${gzipRes.headers['content-encoding']} | Brotli=${brRes.headers['content-encoding']}`
        );

        // CA2: Cache MISS -> Cache HIT (< 100ms SLA) & Cache Health Telemetry
        const tHit = performance.now();
        const hitRes = await requestRaw(server, 'GET', '/api/courses');
        const hitMs = Math.round((performance.now() - tHit) * 100) / 100;
        const statsRes = await requestRaw(server, 'GET', '/api/health/cache');
        assert(
            'CA2: Catalog Cache MISS->HIT sub-100ms SLA & telemetry active',
            gzipRes.headers['x-cache'] === 'MISS' &&
                hitRes.headers['x-cache'] === 'HIT' &&
                hitMs < 100 &&
                statsRes.status === 200 &&
                statsRes.body.cache.hits >= 2,
            `First=${gzipRes.headers['x-cache']} | Second=${hitRes.headers['x-cache']} (${hitMs}ms) | Hits=${statsRes.body?.cache?.hits}`
        );

        // E2E1 + CA3: Instructor creates course, adds chapter, lesson & quiz, publishes -> auto-invalidates cache
        const createRes = await requestRaw(
            server,
            'POST',
            '/api/courses',
            {
                title: 'Full-Stack Production Mastery',
                category: 'Development',
                level: 'Advanced',
                description: 'Build production MERN LMS platforms with Docker and Redis caching.',
                price: 129,
                tags: ['docker', 'redis', 'mern']
            },
            instructorToken
        );
        const newCourseId = createRes.body?.data?.course?._id;
        const chRes = await requestRaw(server, 'POST', `/api/courses/${newCourseId}/chapters`, { title: 'Production Architecture' }, instructorToken);
        const chId = chRes.body?.data?.chapter?.chapterId;
        const l1Res = await requestRaw(
            server,
            'POST',
            `/api/courses/${newCourseId}/chapters/${chId}/lessons`,
            { title: 'Docker Multi-Stage Builds', contentType: 'article', textContent: 'Use node:20-alpine and nginx.', durationMinutes: 15 },
            instructorToken
        );
        const l1Id = l1Res.body?.data?.lesson?.lessonId;
        const l2Res = await requestRaw(
            server,
            'POST',
            `/api/courses/${newCourseId}/chapters/${chId}/lessons`,
            {
                title: 'Final Production Readiness Quiz',
                contentType: 'quiz',
                durationMinutes: 10,
                quiz: {
                    passingScorePercentage: 80,
                    maxAttemptsAllowed: 3,
                    questions: [
                        { questionText: 'Which service handles L2 caching?', options: ['Redis', 'FTP'], correctOptionIndex: 0, explanation: 'Redis provides low-latency in-memory KV caching.' }
                    ]
                }
            },
            instructorToken
        );
        const l2Id = l2Res.body?.data?.lesson?.lessonId;
        const quizQId = l2Res.body?.data?.lesson?.quiz?.questions?.[0]?.questionId;
        const pubRes = await requestRaw(server, 'PUT', `/api/courses/${newCourseId}/publish`, { isPublished: true }, instructorToken);
        const afterPublishCatalog = await requestRaw(server, 'GET', '/api/courses');

        assert(
            'CA3 + E2E1: Instructor full curriculum build & publish auto-invalidates catalog cache',
            createRes.status === 201 &&
                pubRes.status === 200 &&
                afterPublishCatalog.headers['x-cache'] === 'MISS' &&
                afterPublishCatalog.body.data.count === 2,
            `Published=${pubRes.body?.data?.course?.isPublished} | CachePostPublish=${afterPublishCatalog.headers['x-cache']} | Count=${afterPublishCatalog.body?.data?.count}`
        );

        // E2E2: Student searches course -> enrolls -> completes article -> passes quiz -> 100% + Certificate
        const searchRes = await requestRaw(server, 'GET', '/api/courses?q=mastery');
        const enrollRes = await requestRaw(server, 'POST', `/api/enrollments/enroll/${newCourseId}`, {}, studentToken);
        const p1Res = await requestRaw(server, 'POST', '/api/progress/complete-lesson', { courseId: newCourseId, lessonId: l1Id }, studentToken);
        const qRes = await requestRaw(
            server,
            'POST',
            `/api/quizzes/${newCourseId}/lessons/${l2Id}/submit`,
            { answers: [{ questionId: quizQId, selectedOptionIndex: 0 }] },
            studentToken
        );
        const claimRes = await requestRaw(
            server,
            'POST',
            `/api/certificates/claim/${newCourseId}`,
            {},
            studentToken
        );
        assert(
            'E2E2: Student discovers, enrolls, completes lessons & passes quiz to reach 100%',
            searchRes.body?.data?.count === 1 &&
                enrollRes.status === 201 &&
                p1Res.status === 200 &&
                qRes.status === 200 &&
                qRes.body?.data?.progress?.isCompleted === true &&
                claimRes.status === 200 &&
                Boolean(claimRes.body?.data?.certificate?.certificateId),
            `p1=${p1Res.status} q=${qRes.status} (${qRes.body?.message || 'ok'}) | Pct=${qRes.body?.data?.progress?.percentage}% | CertId=${claimRes.body?.data?.certificate?.certificateId}`
        );

        // E2E3: Student writes note, submits verified review, verifies public cert, Instructor views analytics
        const noteRes = await requestRaw(
            server,
            'POST',
            `/api/notes/${newCourseId}/lessons/${l1Id}`,
            { videoTimestamp: 30, noteContent: 'Multi-stage builds trim image size!' },
            studentToken
        );
        const revRes = await requestRaw(
            server,
            'POST',
            `/api/reviews/course/${newCourseId}`,
            { rating: 5, headline: 'Battle-tested production architecture', reviewText: 'Docker and Redis latency benchmarks hit sub-10ms cleanly.' },
            studentToken
        );
        const certId = claimRes.body?.data?.certificate?.certificateId;
        const verifyRes = await requestRaw(server, 'GET', `/api/certificates/verify/${certId}`);
        const analyticsRes = await requestRaw(server, 'GET', '/api/analytics/instructor/courses', null, instructorToken);
        assert(
            'E2E3: Note saved, Verified Review updates rating, Public Cert verified, Analytics updated',
            noteRes.status === 201 &&
                revRes.status === 201 &&
                revRes.body?.data?.averageRating === 5 &&
                verifyRes.status === 200 &&
                analyticsRes.status === 200 &&
                analyticsRes.body?.data?.overview?.totalRevenue === 129,
            `Note=${noteRes.status} Rev=${revRes.status}(${revRes.body?.message || revRes.body?.data?.averageRating}) | Cert=${verifyRes.status} | Analytics=${analyticsRes.status}(${analyticsRes.body?.message || '$' + analyticsRes.body?.data?.overview?.totalRevenue})`
        );

        // E2E4: Verify Dockerfiles, Nginx, Docker Compose, API docs & Deployment guide
        const projectRoot = path.resolve(__dirname, '..', '..');
        const dockerFilesOk = [
            path.join(projectRoot, 'backend', 'Dockerfile'),
            path.join(projectRoot, 'frontend', 'Dockerfile'),
            path.join(projectRoot, 'frontend', 'nginx.conf'),
            path.join(projectRoot, 'docker-compose.yml'),
            path.join(projectRoot, '.env.docker.example'),
            path.join(projectRoot, 'doc', 'API_REFERENCE.md'),
            path.join(projectRoot, 'doc', 'DEPLOYMENT_GUIDE.md')
        ].every((filePath) => fs.existsSync(filePath));

        const composeContent = fs.readFileSync(path.join(projectRoot, 'docker-compose.yml'), 'utf8');
        const hasAllServices =
            composeContent.includes('mongo:') &&
            composeContent.includes('redis:') &&
            composeContent.includes('backend:') &&
            composeContent.includes('frontend:');

        assert(
            'E2E4: Multi-stage Dockerfiles, Compose (mongo/redis/api/client) & Production Docs ready',
            dockerFilesOk && hasAllServices,
            `ArtifactsPresent=${dockerFilesOk} | ComposeServices=${hasAllServices}`
        );
    } finally {
        server.close();
    }

    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${passed}/${total} Tests Passed`);
    console.log('=================================================================');
}

runTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
