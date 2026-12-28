require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const DiscussionThread = require('../models/DiscussionThread');
const StudentNote = require('../models/StudentNote');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const { issueCertificateForCourse } = require('../services/CertificateService');
const { seedDatabase: seedCoreBaseline } = require('./seedCoreData');

/**
 * Full 30-Day Showcase Seeder (PM Demo Ready)
 * Populates:
 * - 2 Instructors (elena@luma.dev, marcus@luma.dev)
 * - 4 Students (alex@luma.dev, maya@luma.dev, priya@luma.dev, samir@luma.dev)
 * - 5 Multi-Chapter Published Courses (videos, YouTube embed, quizzes, tags, free & paid, Code Lab sandbox)
 * - Active, Graduate (100% + Certificate), Steady, & At-Risk (ML Risk Predictor + High-Fail Quiz) telemetry
 * - Lesson Q&A + Verified Instructor Answers, Private Timestamped Notes, Announcements, Notifications & Verified Reviews
 */
async function seedShowcase() {
    // Run baseline seeder first cleanly (closes connection on exit, so we reconnect right below)
    await seedCoreBaseline({ reset: false });
    await connectDB();

    const extraUsers = [
        {
            name: 'Marcus Vance',
            email: 'marcus@luma.dev',
            password: 'Instructor@123',
            role: 'instructor',
            avatar: ''
        },
        {
            name: 'Priya Sharma',
            email: 'priya@luma.dev',
            password: 'Student@123',
            role: 'student',
            avatar: ''
        },
        {
            name: 'Samir Patel',
            email: 'samir@luma.dev',
            password: 'Student@123',
            role: 'student',
            avatar: ''
        }
    ];

    for (const u of extraUsers) {
        const exists = await User.findOne({ email: u.email });
        if (!exists) {
            await User.create(u);
        }
    }

    const [elena, marcus, alex, maya, priya, samir] = await Promise.all([
        User.findOne({ email: 'elena@luma.dev' }),
        User.findOne({ email: 'marcus@luma.dev' }),
        User.findOne({ email: 'alex@luma.dev' }),
        User.findOne({ email: 'maya@luma.dev' }),
        User.findOne({ email: 'priya@luma.dev' }),
        User.findOne({ email: 'samir@luma.dev' })
    ]);

    // Enrich baseline courses with tags for Day 26 instant full-text search
    await Course.updateOne(
        { title: 'Modern Frontend Foundations' },
        { $set: { tags: ['react', 'frontend', 'javascript', 'hooks'] } }
    );
    await Course.updateOne(
        { title: 'UI Design Systems That Scale' },
        { $set: { tags: ['design', 'ui', 'accessibility', 'figma'] } }
    );
    await Course.updateOne(
        { title: 'Product Strategy & Growth' },
        { $set: { tags: ['business', 'product', 'growth', 'strategy'] } }
    );

    // 2 additional Courses by Instructor Marcus (Free Code Playground + Paid Systems Engineering)
    const marcusCourses = [
        {
            title: 'Python & Algorithms Code Lab (Free)',
            slug: 'python-algorithms-code-lab',
            subtitle: 'Interactive browser WASM Python & JavaScript coding exercises with instant test-case feedback.',
            description:
                'Practice core problem solving and algorithmic thinking directly in your browser sandbox with zero local setup.',
            category: 'Data & AI',
            level: 'Beginner',
            language: 'English',
            tags: ['python', 'algorithms', 'wasm', 'coding', 'free'],
            price: 0,
            thumbnailUrl: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=800&auto=format&fit=crop',
            isPublished: true,
            instructorId: marcus._id,
            chapters: [
                {
                    chapterId: 'ch_py_1',
                    title: 'Interactive Coding Foundations',
                    order: 1,
                    summary: 'Run Python and JS functions safely inside your browser sandbox.',
                    lessons: [
                        {
                            lessonId: 'les_py_1',
                            title: 'How WebAssembly Sandboxes Run Code Safely',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
                            durationMinutes: 9,
                            isFreePreview: true
                        },
                        {
                            lessonId: 'les_py_2',
                            title: 'Code Lab: Array Sum & Complexity Check',
                            order: 2,
                            contentType: 'article',
                            textContent:
                                '# Interactive Practice\n\nOpen the **Code Lab** panel below and click **Run & Test** to verify your `solve(nums)` implementation in JavaScript or Python.',
                            durationMinutes: 15,
                            isFreePreview: false,
                            codePlayground: {
                                enabled: true,
                                language: 'python',
                                instructions: 'Return the sum of integer list nums in solve(nums).',
                                starterCode: `def solve(nums):\n    return sum(nums)\n\nprint("Result:", solve([4, 6, 10]))`,
                                testCases: [
                                    { label: 'Positive list', callExpression: 'solve([4, 6, 10])', expectedOutput: '20' },
                                    { label: 'Empty list -> 0', callExpression: 'solve([])', expectedOutput: '0' },
                                    { label: 'Mixed negatives', callExpression: 'solve([12, -5, 3])', expectedOutput: '10' }
                                ]
                            }
                        }
                    ]
                },
                {
                    chapterId: 'ch_py_2',
                    title: 'Algorithm Verification Quiz',
                    order: 2,
                    summary: 'Validate your runtime reasoning.',
                    lessons: [
                        {
                            lessonId: 'les_py_3',
                            title: 'Sandbox & Runtime Assessment',
                            order: 1,
                            contentType: 'quiz',
                            textContent: 'Pass with 80% or higher to complete this free course.',
                            durationMinutes: 10,
                            isFreePreview: false,
                            quiz: {
                                passingScorePercentage: 80,
                                maxAttemptsAllowed: 3,
                                questions: [
                                    {
                                        questionId: 'q_py_1',
                                        questionText: 'Where does the Luma Code Lab execute student code?',
                                        options: [
                                            'Directly in an isolated browser sandbox (Zero server risk)',
                                            'Inside the production MongoDB container',
                                            'As root on the API server'
                                        ],
                                        correctOptionIndex: 0,
                                        explanation: 'All JavaScript Workers and Python WASM snippets execute client-side inside the browser.'
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        },
        {
            title: 'Full-Stack MERN & Docker Production',
            slug: 'fullstack-mern-docker-production',
            subtitle: 'Master Redis caching, global security hardening, and multi-stage Docker deployments.',
            description:
                'Engineer enterprise Node.js and React platforms with sub-100ms caching, SSE real-time telemetry, and container orchestration.',
            category: 'Development',
            level: 'Advanced',
            language: 'English',
            tags: ['docker', 'redis', 'mern', 'nodejs', 'production'],
            price: 99,
            thumbnailUrl: 'https://images.unsplash.com/photo-1667372393119-3d4c48d07fc9?w=800&auto=format&fit=crop',
            isPublished: true,
            instructorId: marcus._id,
            chapters: [
                {
                    chapterId: 'ch_dock_1',
                    title: 'Caching & Latency SLAs',
                    order: 1,
                    summary: 'Reduce catalog response times under 100ms with cache invalidation.',
                    lessons: [
                        {
                            lessonId: 'les_dock_1',
                            title: 'Cache-Aside Architecture & Compression',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            durationMinutes: 16,
                            isFreePreview: true
                        },
                        {
                            lessonId: 'les_dock_2',
                            title: 'Multi-Stage Dockerfile Blueprint',
                            order: 2,
                            contentType: 'article',
                            textContent:
                                '# Production Dockerfiles\n\nSeparate dependency installation (`npm ci --omit=dev`) from runtime layers and run processes under non-root `USER node`.',
                            durationMinutes: 12,
                            isFreePreview: false,
                            codePlayground: {
                                enabled: true,
                                language: 'javascript',
                                instructions: 'Build a cache hit-rate calculator solve(hits, misses).',
                                starterCode: `function solve(hits) {\n  return hits > 0 ? Math.round((hits / (hits + 2)) * 100) : 0;\n}\n\nconsole.log('Hit rate %:', solve(8));`,
                                testCases: [
                                    { label: '8 hits / 2 misses -> 80%', callExpression: 'solve(8)', expectedOutput: '80' },
                                    { label: '0 hits -> 0%', callExpression: 'solve(0)', expectedOutput: '0' }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ];

    for (const c of marcusCourses) {
        const exists = await Course.findOne({ title: c.title });
        if (!exists) {
            await Course.create(c);
        }
    }

    const mff = await Course.findOne({ title: 'Modern Frontend Foundations' });
    const uds = await Course.findOne({ title: 'UI Design Systems That Scale' });
    const psg = await Course.findOne({ title: 'Product Strategy & Growth' });
    const pyLab = await Course.findOne({ title: 'Python & Algorithms Code Lab (Free)' });
    const mernDocker = await Course.findOne({ title: 'Full-Stack MERN & Docker Production' });

    const now = Date.now();

    // Enroll Alex into Python Code Lab (50% progress) alongside Modern Frontend (33%)
    await Enrollment.findOneAndUpdate(
        { studentId: alex._id, courseId: pyLab._id },
        { $set: { status: 'active', lastAccessedAt: new Date() }, $setOnInsert: { enrolledAt: new Date(now - 2 * 86400000) } },
        { upsert: true }
    );
    await Progress.findOneAndUpdate(
        { studentId: alex._id, courseId: pyLab._id },
        {
            $set: {
                completedLessons: [{ lessonId: 'les_py_1', completedAt: new Date(now - 86400000) }],
                currentLessonId: 'les_py_2',
                percentage: 33,
                isCompleted: false
            }
        },
        { upsert: true }
    );

    // Priya: Steady active learner in Modern Frontend (67%) & MERN Docker (50%) -> Eligible (>=25%) to leave reviews
    await Enrollment.findOneAndUpdate(
        { studentId: priya._id, courseId: mff._id },
        { $set: { status: 'active', lastAccessedAt: new Date(now - 3600000) }, $setOnInsert: { enrolledAt: new Date(now - 6 * 86400000) } },
        { upsert: true }
    );
    await Progress.findOneAndUpdate(
        { studentId: priya._id, courseId: mff._id },
        {
            $set: {
                completedLessons: [
                    { lessonId: 'les_mff_1', completedAt: new Date(now - 5 * 86400000) },
                    { lessonId: 'les_mff_2', completedAt: new Date(now - 4 * 86400000) },
                    { lessonId: 'les_mff_3', completedAt: new Date(now - 2 * 86400000) },
                    { lessonId: 'les_mff_4', completedAt: new Date(now - 86400000) }
                ],
                currentLessonId: 'les_mff_5',
                percentage: 67,
                isCompleted: false
            }
        },
        { upsert: true }
    );

    await Enrollment.findOneAndUpdate(
        { studentId: priya._id, courseId: mernDocker._id },
        { $set: { status: 'active', lastAccessedAt: new Date() }, $setOnInsert: { enrolledAt: new Date(now - 2 * 86400000) } },
        { upsert: true }
    );
    await Progress.findOneAndUpdate(
        { studentId: priya._id, courseId: mernDocker._id },
        {
            $set: {
                completedLessons: [{ lessonId: 'les_dock_1', completedAt: new Date(now - 86400000) }],
                currentLessonId: 'les_dock_2',
                percentage: 50,
                isCompleted: false
            }
        },
        { upsert: true }
    );

    // Samir: At-Risk Learner in Modern Frontend (17% complete, inactive 14 days, 2 failed quiz attempts -> triggers ML High Risk & >50% Quiz Fail highlight)
    await Enrollment.findOneAndUpdate(
        { studentId: samir._id, courseId: mff._id },
        { $set: { status: 'active', lastAccessedAt: new Date(now - 14 * 86400000) }, $setOnInsert: { enrolledAt: new Date(now - 20 * 86400000) } },
        { upsert: true }
    );
    await Progress.findOneAndUpdate(
        { studentId: samir._id, courseId: mff._id },
        {
            $set: {
                completedLessons: [{ lessonId: 'les_mff_1', completedAt: new Date(now - 15 * 86400000) }],
                currentLessonId: 'les_mff_2',
                percentage: 17,
                isCompleted: false
            }
        },
        { upsert: true }
    );

    // Quiz Submissions (Priya passes MFF Quiz; Samir fails twice to trigger >50% fail highlight in Instructor Analytics)
    const quizEntries = [
        {
            studentId: priya._id,
            courseId: mff._id,
            lessonId: 'les_mff_4',
            attemptNumber: 1,
            answers: [
                { questionId: 'q_mff_1', selectedOptionIndex: 0, isCorrect: true },
                { questionId: 'q_mff_2', selectedOptionIndex: 1, isCorrect: true }
            ],
            scorePercentage: 100,
            correctCount: 2,
            totalQuestions: 2,
            passed: true,
            submittedAt: new Date(now - 86400000)
        },
        {
            studentId: samir._id,
            courseId: mff._id,
            lessonId: 'les_mff_4',
            attemptNumber: 1,
            answers: [
                { questionId: 'q_mff_1', selectedOptionIndex: 1, isCorrect: false },
                { questionId: 'q_mff_2', selectedOptionIndex: 0, isCorrect: false }
            ],
            scorePercentage: 0,
            correctCount: 0,
            totalQuestions: 2,
            passed: false,
            submittedAt: new Date(now - 14 * 86400000)
        },
        {
            studentId: samir._id,
            courseId: mff._id,
            lessonId: 'les_mff_4',
            attemptNumber: 2,
            answers: [
                { questionId: 'q_mff_1', selectedOptionIndex: 2, isCorrect: false },
                { questionId: 'q_mff_2', selectedOptionIndex: 1, isCorrect: true }
            ],
            scorePercentage: 50,
            correctCount: 1,
            totalQuestions: 2,
            passed: false,
            submittedAt: new Date(now - 13 * 86400000)
        }
    ];

    for (const qSub of quizEntries) {
        await QuizSubmission.findOneAndUpdate(
            {
                studentId: qSub.studentId,
                courseId: qSub.courseId,
                lessonId: qSub.lessonId,
                attemptNumber: qSub.attemptNumber
            },
            { $setOnInsert: qSub },
            { upsert: true }
        );
    }

    // Lesson Q&A Threads with Timestamp + Instructor Verified Answer
    const existingThread = await DiscussionThread.findOne({ courseId: mff._id, lessonId: 'les_mff_1' });
    if (!existingThread) {
        await DiscussionThread.create([
            {
                courseId: mff._id,
                lessonId: 'les_mff_1',
                studentId: alex._id,
                authorName: alex.name,
                authorRole: 'student',
                title: 'Should API service helpers live outside React components?',
                content: 'At 02:10 in the video, should Axios interceptors always live in src/services/api.js?',
                videoTimestamp: 130,
                upvotes: [priya._id],
                hasVerifiedAnswer: true,
                replies: [
                    {
                        authorId: elena._id,
                        authorName: elena.name,
                        authorRole: 'instructor',
                        content:
                            'Yes! Keeping Axios interceptors in src/services/api.js decouples authentication headers from UI components cleanly.',
                        isVerifiedAnswer: true
                    }
                ]
            },
            {
                courseId: pyLab._id,
                lessonId: 'les_py_1',
                studentId: alex._id,
                authorName: alex.name,
                authorRole: 'student',
                title: 'Can I switch between Python and JavaScript in Code Lab?',
                content: 'Will both JS Worker and Python WASM run automated test assertions?',
                videoTimestamp: 45,
                upvotes: [maya._id],
                hasVerifiedAnswer: true,
                replies: [
                    {
                        authorId: marcus._id,
                        authorName: marcus.name,
                        authorRole: 'instructor',
                        content:
                            'Yes! Use the language switcher in Code Lab to execute both JS Worker (with loop timeout guard) and Python WASM sandbox.',
                        isVerifiedAnswer: true
                    }
                ]
            }
        ]);
    }

    // Private Timestamped Notes for Alex
    const existingNote = await StudentNote.findOne({ studentId: alex._id, courseId: mff._id });
    if (!existingNote) {
        await StudentNote.create([
            {
                studentId: alex._id,
                courseId: mff._id,
                lessonId: 'les_mff_1',
                lessonTitle: 'Welcome & Frontend Architecture Overview',
                videoTimestamp: 95,
                noteContent: 'Key architecture rule: Keep pages lightweight and isolate domain API clients.'
            },
            {
                studentId: alex._id,
                courseId: mff._id,
                lessonId: 'les_mff_3',
                lessonTitle: 'Immutable State Patterns in React',
                videoTimestamp: 140,
                noteContent: 'Always return new array/object references inside setState for shallow reference checks.'
            }
        ]);
    }

    // Announcements & Notifications
    const existingAnn = await Announcement.findOne({ courseId: mff._id });
    if (!existingAnn) {
        await Announcement.create([
            {
                courseId: mff._id,
                instructorId: elena._id,
                instructorName: elena.name,
                title: 'Week 4 Live Architecture Q&A + Practice Quizzes Ready',
                message: 'Check out Module 2 checkpoints and try the new Ask Luma AI tutor inside your lesson drawer!',
                priority: 'important'
            }
        ]);
    }

    const existingNotif = await Notification.findOne({ recipientId: alex._id });
    if (!existingNotif) {
        await Notification.create([
            {
                recipientId: alex._id,
                courseId: mff._id,
                type: 'qa_reply',
                title: 'Instructor Verified Answer on Your Question',
                message: 'Dr. Elena Vance replied with a Verified Answer on "Welcome & Frontend Architecture Overview".',
                link: `/learn/${mff._id}?lesson=les_mff_1`,
                isRead: false
            },
            {
                recipientId: alex._id,
                courseId: mff._id,
                type: 'announcement',
                title: 'New Announcement: Practice Quizzes Ready',
                message: 'Check out Module 2 checkpoints and Ask Luma AI in Classroom.',
                link: `/learn/${mff._id}`,
                isRead: false
            }
        ]);
    }

    // Verified Reviews & Course Rating Sync
    const reviewSpecs = [
        {
            course: psg,
            student: maya,
            rating: 5,
            headline: 'Practical growth loops & real EdTech metrics',
            reviewText: 'Loved the auto-resume flow and clean graduation certificate experience.',
            pct: 100
        },
        {
            course: mff,
            student: priya,
            rating: 5,
            headline: 'Best structured React 19 curriculum',
            reviewText: 'Clear video walkthroughs, timestamped Q&A, and optimistic UI patterns.',
            pct: 67
        },
        {
            course: mff,
            student: alex,
            rating: 4,
            headline: 'Super fast classroom & helpful AI tutor',
            reviewText: 'Ask Luma AI and timestamped Markdown notes make revision effortless.',
            pct: 33
        },
        {
            course: mernDocker,
            student: priya,
            rating: 5,
            headline: 'Production Docker & Redis masterclass',
            reviewText: 'Seeing 2ms cached API responses and multi-stage containers click together is awesome.',
            pct: 50
        }
    ];

    for (const r of reviewSpecs) {
        await Review.findOneAndUpdate(
            { courseId: r.course._id, studentId: r.student._id },
            {
                $setOnInsert: {
                    courseId: r.course._id,
                    studentId: r.student._id,
                    rating: r.rating,
                    headline: r.headline,
                    reviewText: r.reviewText,
                    completionPercentageAtReview: r.pct,
                    verifiedLearner: true,
                    helpfulVotes: [maya._id]
                }
            },
            { upsert: true }
        );

        const courseReviews = await Review.find({ courseId: r.course._id }).lean();
        const avg =
            courseReviews.length > 0
                ? Math.round(
                      (courseReviews.reduce((s, item) => s + item.rating, 0) / courseReviews.length) *
                          10
                  ) / 10
                : 0;
        await Course.findByIdAndUpdate(r.course._id, {
            $set: { averageRating: avg, ratingsCount: courseReviews.length }
        });
    }

    // Issue/fetch Maya's Certificate for public verification showcase
    const mayaCert = await issueCertificateForCourse({
        user: maya,
        courseId: psg._id.toString(),
        forceVerifiedComplete: true
    });

    console.log('\n=================================================================');
    console.log(' AXLERO LMS - FULL 30-DAY SHOWCASE DATABASE SEED COMPLETE');
    console.log('=================================================================');
    console.log(' Instructors:');
    console.log('   1) elena@luma.dev   / Instructor@123  (3 Courses, Analytics, Funnel, ML Risk)');
    console.log('   2) marcus@luma.dev  / Instructor@123  (Free Python Code Lab + Docker Course)');
    console.log(' Students:');
    console.log('   1) alex@luma.dev    / Student@123     (33% Mid-Progress, Video, Q&A, Notes, Code Lab)');
    console.log(`   2) maya@luma.dev    / Student@123     (100% Graduate + Cert: ${mayaCert.certificate?.certificateId})`);
    console.log('   3) priya@luma.dev   / Student@123     (67% Active, Verified Reviews & Docker Course)');
    console.log('   4) samir@luma.dev   / Student@123     (17% At-Risk Inactive Learner for ML Risk Predictor)');
    console.log(' Published Courses: 5 (mix of Beginner/Intermediate/Advanced, Free & Paid)');
    console.log('=================================================================\n');

    await mongoose.connection.close();
}

if (require.main === module) {
    seedShowcase()
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('Showcase Seed Failed:', err);
            process.exit(1);
        });
}

module.exports = { seedShowcase };
