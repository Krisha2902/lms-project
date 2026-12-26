/**
 * Axlero LMS - Day 26, 27 & 28 Combined Verification Suite
 * Verifies:
 * - Day 26: Full-text Course schema index, instant search relevance, autocomplete suggestions, & multi-faceted filtering
 * - Day 27: Course Reviews (>=25% completion gate, verified learner badge, weighted average rating recalculation, helpful & delete)
 * - Day 28: Interactive Code Playground lesson schema persistence & secure enrollment-gated delivery (< 200ms SLA)
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day26_27_28_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Review = require('../models/Review');
const app = require('../app');

const INSTRUCTOR_ID = new mongoose.Types.ObjectId('674500000000000000001401');
const STUDENT_EARLY_ID = new mongoose.Types.ObjectId('674500000000000000001402');
const STUDENT_VERIFIED_ID = new mongoose.Types.ObjectId('674500000000000000001403');
const STUDENT_OUTSIDER_ID = new mongoose.Types.ObjectId('674500000000000000001404');

const COURSE_REACT_ID = new mongoose.Types.ObjectId('674500000000000000001460');
const COURSE_PY_ID = new mongoose.Types.ObjectId('674500000000000000001461');

const earlyStudentToken = jwt.sign({ id: STUDENT_EARLY_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const verifiedStudentToken = jwt.sign({ id: STUDENT_VERIFIED_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
const outsiderToken = jwt.sign({ id: STUDENT_OUTSIDER_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const mockCourses = [
    {
        _id: COURSE_REACT_ID,
        title: 'React State & Modern Architecture',
        slug: 'react-state-architecture',
        subtitle: 'Build scalable hooks, reducers, and UI systems',
        description: 'Deep dive into React state machines and testing patterns.',
        category: 'Development',
        level: 'Intermediate',
        price: 79,
        tags: ['react', 'hooks', 'frontend'],
        averageRating: 0,
        ratingsCount: 0,
        isPublished: true,
        instructorId: { _id: INSTRUCTOR_ID, name: 'Marcus Vance' },
        createdAt: new Date('2026-12-01T10:00:00Z'),
        chapters: [
            {
                chapterId: 'ch_r1',
                title: 'Core Patterns',
                order: 1,
                lessons: [
                    {
                        lessonId: 'les_r1',
                        title: 'Reducer Challenge Lab',
                        order: 1,
                        contentType: 'article',
                        textContent: 'Implement deterministic reducer sum logic.',
                        durationMinutes: 45,
                        isFreePreview: false,
                        codePlayground: {
                            enabled: true,
                            language: 'javascript',
                            instructions: 'Write solve(nums) returning array sum.',
                            starterCode: 'function solve(nums) { return nums.reduce((a,b) => a + b, 0); }',
                            testCases: [{ label: 'Sum', callExpression: 'solve([2,3])', expectedOutput: '5' }]
                        }
                    }
                ]
            }
        ]
    },
    {
        _id: COURSE_PY_ID,
        title: 'Python Data Algorithms Bootcamp',
        slug: 'python-data-algorithms',
        subtitle: 'Free introduction to Python problem solving',
        description: 'Master Python lists, dictionaries, and WASM runtime drills.',
        category: 'Data & AI',
        level: 'Beginner',
        price: 0,
        tags: ['python', 'algorithms', 'wasm'],
        averageRating: 4.5,
        ratingsCount: 2,
        isPublished: true,
        instructorId: { _id: INSTRUCTOR_ID, name: 'Elena Rostova' },
        createdAt: new Date('2026-12-10T10:00:00Z'),
        chapters: [
            {
                chapterId: 'ch_p1',
                title: 'Getting Started',
                order: 1,
                lessons: [
                    {
                        lessonId: 'les_p1',
                        title: 'Python Lists Intro',
                        order: 1,
                        contentType: 'video',
                        durationMinutes: 25,
                        isFreePreview: true
                    }
                ]
            }
        ]
    }
];

const mockEnrollments = [
    {
        _id: new mongoose.Types.ObjectId(),
        courseId: COURSE_REACT_ID,
        studentId: STUDENT_EARLY_ID,
        status: 'active',
        progress: { percentage: 10, completedLessonIds: [] }
    },
    {
        _id: new mongoose.Types.ObjectId(),
        courseId: COURSE_REACT_ID,
        studentId: STUDENT_VERIFIED_ID,
        status: 'active',
        progress: { percentage: 60, completedLessonIds: ['les_r1'] }
    }
];

let mockReviews = [];

const usersById = {
    [INSTRUCTOR_ID.toString()]: { _id: INSTRUCTOR_ID, name: 'Marcus Vance', email: 'm@luma.dev', role: 'instructor', isActive: true },
    [STUDENT_EARLY_ID.toString()]: { _id: STUDENT_EARLY_ID, name: 'Early Ethan', email: 'e@luma.dev', role: 'student', isActive: true },
    [STUDENT_VERIFIED_ID.toString()]: { _id: STUDENT_VERIFIED_ID, name: 'Verified Maya', email: 'v@luma.dev', role: 'student', isActive: true },
    [STUDENT_OUTSIDER_ID.toString()]: { _id: STUDENT_OUTSIDER_ID, name: 'Outsider Omar', email: 'o@luma.dev', role: 'student', isActive: true }
};

function setupMocks() {
    User.findById = (id) => {
        const user = usersById[id.toString()] || null;
        return {
            select: () => ({
                lean: async () => user,
                then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
            }),
            lean: async () => user,
            then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
        };
    };

    Course.find = (filter = {}) => ({
        select() { return this; },
        populate() { return this; },
        lean: async () =>
            mockCourses.filter((c) => {
                if (filter.isPublished !== undefined && c.isPublished !== filter.isPublished) return false;
                if (filter.category && c.category !== filter.category) return false;
                if (filter.level && c.level !== filter.level) return false;
                if (filter.price === 0 && c.price !== 0) return false;
                if (filter.price && filter.price.$gt !== undefined && !(c.price > filter.price.$gt)) return false;
                return true;
            })
    });

    Course.findById = (id) => {
        const found = mockCourses.find((c) => c._id.toString() === id.toString()) || null;
        return {
            select() { return this; },
            lean: async () => found
        };
    };

    Course.findByIdAndUpdate = async (id, update) => {
        const found = mockCourses.find((c) => c._id.toString() === id.toString());
        if (found && update?.$set) Object.assign(found, update.$set);
        return found || null;
    };

    Enrollment.findOne = (query = {}) => {
        const match =
            mockEnrollments.find(
                (e) =>
                    e.courseId.toString() === query.courseId?.toString() &&
                    e.studentId.toString() === query.studentId?.toString()
            ) || null;
        return {
            select() { return this; },
            lean: async () => match
        };
    };

    Review.find = (query = {}) => {
        const list = mockReviews
            .filter((r) => !query.courseId || r.courseId.toString() === query.courseId.toString())
            .map((r) => ({
                ...r,
                studentId: usersById[r.studentId.toString()] || r.studentId
            }));
        return {
            select() { return this; },
            populate() { return this; },
            sort() { return this; },
            lean: async () => list
        };
    };

    Review.findOne = async (query = {}) => {
        const found = mockReviews.find(
            (r) =>
                r.courseId.toString() === query.courseId?.toString() &&
                r.studentId.toString() === query.studentId?.toString()
        );
        if (!found) return null;
        return Object.assign(found, {
            save: async () => found
        });
    };

    Review.create = async (payload) => {
        const doc = {
            _id: new mongoose.Types.ObjectId(),
            helpfulVotes: [],
            createdAt: new Date(),
            ...payload
        };
        mockReviews.push(doc);
        return doc;
    };

    Review.findById = (id) => {
        const idx = mockReviews.findIndex((r) => r._id.toString() === id.toString());
        const doc = idx >= 0 ? mockReviews[idx] : null;
        if (doc) {
            doc.save = async () => doc;
            doc.deleteOne = async () => {
                mockReviews = mockReviews.filter((r) => r._id.toString() !== id.toString());
            };
        }
        const queryObj = {
            populate() { return queryObj; },
            lean: async () =>
                doc
                    ? { ...doc, studentId: usersById[doc.studentId.toString()] || doc.studentId }
                    : null,
            then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
        };
        return queryObj;
    };
}

function request(server, method, path, body = null, token = null) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : null;
        const headers = {};
        if (payload) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(payload);
        }
        if (token) headers.Authorization = `Bearer ${token}`;

        const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path, method, headers }, (res) => {
            let raw = '';
            res.on('data', (chunk) => { raw += chunk; });
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, body: JSON.parse(raw) });
                } catch {
                    resolve({ status: res.statusCode, body: raw });
                }
            });
        });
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
        // SR1: Schema defines full-text index & suggestions endpoint returns fast results
        const indexes = Course.schema.indexes();
        const hasTextIdx = indexes.some(([fields]) => fields.title === 'text' && fields.tags === 'text');
        const sugRes = await request(server, 'GET', '/api/courses/suggestions?q=py');
        assert(
            'SR1: Course full-text schema index & live suggestions endpoint',
            hasTextIdx && sugRes.status === 200 && sugRes.body.data.suggestions.length === 1 && sugRes.body.data.suggestions[0].slug === 'python-data-algorithms',
            `TextIdx: ${hasTextIdx} | Suggestions: ${sugRes.body.data?.suggestions?.map((s) => s.title).join(', ')}`
        );

        // SR2: Instant search q=react matches tags/title
        const searchRes = await request(server, 'GET', '/api/courses?q=react');
        assert(
            'SR2: Instant full-text keyword search filters relevant course',
            searchRes.status === 200 && searchRes.body.data.count === 1 && searchRes.body.data.courses[0].slug === 'react-state-architecture',
            `Count: ${searchRes.body.data?.count} | Match: ${searchRes.body.data?.courses?.[0]?.title}`
        );

        // SR3: Multi-faceted filtering (priceType=free, level=Beginner, maxDuration=30, sort=rating)
        const filterRes = await request(server, 'GET', '/api/courses?priceType=free&level=Beginner&maxDuration=30&sort=rating');
        assert(
            'SR3: Multi-faceted filters (priceType + level + maxDuration + sort)',
            filterRes.status === 200 && filterRes.body.data.count === 1 && filterRes.body.data.courses[0].slug === 'python-data-algorithms',
            `Count: ${filterRes.body.data?.count} | Duration: ${filterRes.body.data?.courses?.[0]?.totalDurationMinutes}m`
        );

        // RV1: Review blocked when not enrolled or completion < 25%
        const outsiderReview = await request(
            server,
            'POST',
            `/api/reviews/course/${COURSE_REACT_ID}`,
            { rating: 5, headline: 'Great!', reviewText: 'Trying to review without enrolling.' },
            outsiderToken
        );
        const earlyReview = await request(
            server,
            'POST',
            `/api/reviews/course/${COURSE_REACT_ID}`,
            { rating: 5, headline: 'Great!', reviewText: 'Only 10 percent completed so far.' },
            earlyStudentToken
        );
        assert(
            'RV1: Blocks non-enrolled & < 25% completed students from reviewing (403)',
            outsiderReview.status === 403 && earlyReview.status === 403,
            `Outsider: ${outsiderReview.status} | Early(10%): ${earlyReview.status}`
        );

        // RV2: Student >= 25% submits verified review -> updates weighted Course averageRating
        const okReview = await request(
            server,
            'POST',
            `/api/reviews/course/${COURSE_REACT_ID}`,
            { rating: 5, headline: 'Production-grade patterns', reviewText: 'Loved the interactive reducer labs and quizzes.' },
            verifiedStudentToken
        );
        const reactCourse = mockCourses.find((c) => c._id.equals(COURSE_REACT_ID));
        assert(
            'RV2: >= 25% learner submits Verified Review & recalculates Course rating',
            okReview.status === 201 &&
                okReview.body.data.review.verifiedLearner === true &&
                reactCourse.averageRating === 5 &&
                reactCourse.ratingsCount === 1,
            `Rating: ${reactCourse.averageRating} (${reactCourse.ratingsCount}) | Verified: ${okReview.body.data?.review?.verifiedLearner}`
        );

        // RV3: Helpful vote & DELETE review recalculates rating cleanly
        const revId = okReview.body.data.review._id;
        const voteRes = await request(server, 'POST', `/api/reviews/${revId}/helpful`, {}, earlyStudentToken);
        const delRes = await request(server, 'DELETE', `/api/reviews/${revId}`, null, verifiedStudentToken);
        assert(
            'RV3: Helpful vote toggle & review deletion recalibrate Course rating',
            voteRes.status === 200 && voteRes.body.data.helpfulCount === 1 && delRes.status === 200 && reactCourse.ratingsCount === 0,
            `Votes: ${voteRes.body.data?.helpfulCount} | RemainingRatings: ${reactCourse.ratingsCount}`
        );

        // SB1: Enrolled student receives codePlayground starterCode & testCases cleanly (< 200ms)
        const t0 = performance.now();
        const lessonRes = await request(server, 'GET', `/api/courses/${COURSE_REACT_ID}/lessons/les_r1/content`, null, verifiedStudentToken);
        const latencyMs = Math.round(performance.now() - t0);
        assert(
            'SB1: Enrolled student fetches interactive Code Playground lesson (< 200ms)',
            lessonRes.status === 200 &&
                lessonRes.body.data.lesson.codePlayground?.enabled === true &&
                lessonRes.body.data.lesson.codePlayground?.testCases?.length === 1 &&
                latencyMs < 200,
            `Lang: ${lessonRes.body.data?.lesson?.codePlayground?.language} | Tests: ${lessonRes.body.data?.lesson?.codePlayground?.testCases?.length} | Latency: ${latencyMs}ms`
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
