require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const { issueCertificateForCourse } = require('../services/CertificateService');

/**
 * Return structured multi-chapter sample course & user definitions for Day 20 Baseline Seed.
 */
function getSeedDataset() {
    const users = [
        {
            name: 'Dr. Elena Vance',
            email: 'elena@luma.dev',
            password: 'Instructor@123',
            role: 'instructor',
            avatar: ''
        },
        {
            name: 'Alex Morgan',
            email: 'alex@luma.dev',
            password: 'Student@123',
            role: 'student',
            avatar: ''
        },
        {
            name: 'Maya Kim',
            email: 'maya@luma.dev',
            password: 'Student@123',
            role: 'student',
            avatar: ''
        }
    ];

    const courses = [
        {
            title: 'Modern Frontend Foundations',
            slug: 'modern-frontend-foundations',
            subtitle: 'Master React 19 component architecture, state machines, and Vite production optimization.',
            description:
                'Build scalable interactive web applications from scratch. You will cover component composition, hooks, optimistic UI updates, routing, and accessibility best practices.',
            category: 'Development',
            level: 'Beginner',
            language: 'English',
            price: 49,
            thumbnailUrl: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&auto=format&fit=crop',
            isPublished: true,
            chapters: [
                {
                    chapterId: 'ch_mff_1',
                    title: 'Foundations & Component Mental Models',
                    order: 1,
                    summary: 'Understand declarative rendering, JSX boundaries, and Vite tooling.',
                    lessons: [
                        {
                            lessonId: 'les_mff_1',
                            title: 'Welcome & Frontend Architecture Overview',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            textContent: '',
                            durationMinutes: 8,
                            isFreePreview: true
                        },
                        {
                            lessonId: 'les_mff_2',
                            title: 'Project Structure & Clean Imports Cheat Sheet',
                            order: 2,
                            contentType: 'article',
                            videoUrl: '',
                            textContent:
                                '# Clean React Structure\n\nKeep domain pages inside `src/pages/` and reusable UI primitives in `src/components/`.\n\n## Golden Rules\n- Separate API clients into `src/services/`\n- Keep components small and single-purpose\n- Guard async effects with cleanup flags',
                            durationMinutes: 6,
                            isFreePreview: true
                        }
                    ]
                },
                {
                    chapterId: 'ch_mff_2',
                    title: 'State Management & Optimistic UI',
                    order: 2,
                    summary: 'Handle nested state immutably and ship sub-200ms responsive interactions.',
                    lessons: [
                        {
                            lessonId: 'les_mff_3',
                            title: 'Immutable State Patterns in React',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            textContent: '',
                            durationMinutes: 14,
                            isFreePreview: false
                        },
                        {
                            lessonId: 'les_mff_4',
                            title: 'Module 2 Checkpoint Quiz',
                            order: 2,
                            contentType: 'quiz',
                            videoUrl: '',
                            textContent: 'Pass with 80% or higher to unlock Chapter 3.',
                            durationMinutes: 10,
                            isFreePreview: false,
                            quiz: {
                                passingScorePercentage: 80,
                                maxAttemptsAllowed: 3,
                                questions: [
                                    {
                                        questionId: 'q_mff_1',
                                        questionText: 'Why should React state updates always create new array/object references?',
                                        options: [
                                            'React relies on reference checks to trigger predictable re-renders',
                                            'JavaScript arrays cannot be modified in browsers',
                                            'It reduces CSS bundle size'
                                        ],
                                        correctOptionIndex: 0,
                                        explanation: 'React compares shallow object references; mutating arrays directly can skip UI updates.'
                                    },
                                    {
                                        questionId: 'q_mff_2',
                                        questionText: 'What is the benefit of Optimistic UI updates?',
                                        options: [
                                            'Skips backend validation completely',
                                            'Reflects expected changes immediately and rolls back on failure',
                                            'Disables HTTP caching'
                                        ],
                                        correctOptionIndex: 1,
                                        explanation: 'Optimistic updates give users instant feedback while synchronizing authoritatively in the background.'
                                    }
                                ]
                            }
                        }
                    ]
                },
                {
                    chapterId: 'ch_mff_3',
                    title: 'Error Boundaries & Production Builds',
                    order: 3,
                    summary: 'Protect rendering pipelines and ship fast Vite bundles.',
                    lessons: [
                        {
                            lessonId: 'les_mff_5',
                            title: 'Isolating Failures with React Error Boundaries',
                            order: 1,
                            contentType: 'article',
                            videoUrl: '',
                            textContent:
                                '# Defensive UI Design\n\nWrap risky media viewports inside an `ErrorBoundary` component so one corrupted payload never crashes the entire classroom.',
                            durationMinutes: 9,
                            isFreePreview: false
                        },
                        {
                            lessonId: 'les_mff_6',
                            title: 'Final Production Build & Verification Quiz',
                            order: 2,
                            contentType: 'quiz',
                            videoUrl: '',
                            textContent: 'Complete this assessment to earn your Modern Frontend Certificate.',
                            durationMinutes: 10,
                            isFreePreview: false,
                            quiz: {
                                passingScorePercentage: 80,
                                maxAttemptsAllowed: 3,
                                questions: [
                                    {
                                        questionId: 'q_mff_f1',
                                        questionText: 'Which lifecycle method lets a React ErrorBoundary render fallback UI?',
                                        options: ['getDerivedStateFromError', 'useMemo', 'renderToString'],
                                        correctOptionIndex: 0,
                                        explanation: 'Static getDerivedStateFromError captures descendant render errors and updates fallback state.'
                                    },
                                    {
                                        questionId: 'q_mff_f2',
                                        questionText: 'Which command verifies static lint rules cleanly in this frontend?',
                                        options: ['npx oxlint src', 'node server.js', 'git init'],
                                        correctOptionIndex: 0,
                                        explanation: 'oxlint validates React hooks, purity, and syntax across src/.'
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        },
        {
            title: 'UI Design Systems That Scale',
            slug: 'ui-design-systems-scale',
            subtitle: 'Design cohesive typography, accessible color palettes, and reusable component libraries.',
            description:
                'Bridge design and engineering with systematic tokens, WCAG AA contrast guidelines, responsive grids, and editorial typography.',
            category: 'Design',
            level: 'Advanced',
            language: 'English',
            price: 69,
            thumbnailUrl: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?w=800&auto=format&fit=crop',
            isPublished: true,
            chapters: [
                {
                    chapterId: 'ch_uds_1',
                    title: 'Design Tokens & Color Semantics',
                    order: 1,
                    summary: 'Establish light/accent contrast pairs and editorial hierarchy.',
                    lessons: [
                        {
                            lessonId: 'les_uds_1',
                            title: 'Anatomy of High-Contrast Token Scales',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            textContent: '',
                            durationMinutes: 11,
                            isFreePreview: true
                        },
                        {
                            lessonId: 'les_uds_2',
                            title: 'Typography Pairings Guide',
                            order: 2,
                            contentType: 'article',
                            videoUrl: '',
                            textContent:
                                '# Sans + Editorial Serif Pairing\n\nPair geometric sans headings (`Plus Jakarta Sans`) with expressive italic display accents (`Playfair Display`) for focal headlines.',
                            durationMinutes: 7,
                            isFreePreview: false
                        }
                    ]
                },
                {
                    chapterId: 'ch_uds_2',
                    title: 'Accessible Layout Primitives',
                    order: 2,
                    summary: 'Keyboard navigation, ARIA roles, and responsive shells.',
                    lessons: [
                        {
                            lessonId: 'les_uds_3',
                            title: 'Focus Management for Modals & Drawers',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            textContent: '',
                            durationMinutes: 13,
                            isFreePreview: false
                        },
                        {
                            lessonId: 'les_uds_4',
                            title: 'Accessibility Audit Check',
                            order: 2,
                            contentType: 'quiz',
                            videoUrl: '',
                            textContent: 'Verify WCAG compliance fundamentals.',
                            durationMinutes: 8,
                            isFreePreview: false,
                            quiz: {
                                passingScorePercentage: 80,
                                maxAttemptsAllowed: 3,
                                questions: [
                                    {
                                        questionId: 'q_uds_1',
                                        questionText: 'What attribute identifies a modal dialog for screen readers?',
                                        options: ['role="dialog" and aria-modal="true"', 'data-popup="yes"', 'tabIndex="-99"'],
                                        correctOptionIndex: 0,
                                        explanation: 'Semantic ARIA dialog attributes announce modal context cleanly to assistive tech.'
                                    }
                                ]
                            }
                        }
                    ]
                },
                {
                    chapterId: 'ch_uds_3',
                    title: 'Print Styles & Exportable Credentials',
                    order: 3,
                    summary: 'Craft multi-medium UI that prints crisply to PDF.',
                    lessons: [
                        {
                            lessonId: 'les_uds_5',
                            title: 'CSS @media print Best Practices',
                            order: 1,
                            contentType: 'article',
                            videoUrl: '',
                            textContent:
                                '# Print-Ready Layouts\n\nUse `@page { size: landscape; }` and hide navigation chrome with `.no-print` classes.',
                            durationMinutes: 6,
                            isFreePreview: false
                        }
                    ]
                }
            ]
        },
        {
            title: 'Product Strategy & Growth',
            slug: 'product-strategy-growth',
            subtitle: 'Align engineering metrics, retention funnels, and outcome-driven roadmaps.',
            description:
                'Learn how high-growth product teams validate hypotheses, instrument conversion & engagement telemetry, and ship iteratively.',
            category: 'Business',
            level: 'Intermediate',
            language: 'English',
            price: 39,
            thumbnailUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&auto=format&fit=crop',
            isPublished: true,
            chapters: [
                {
                    chapterId: 'ch_psg_1',
                    title: 'Outcome Metrics & SLA Thinking',
                    order: 1,
                    summary: 'Define crisp system SLAs alongside business KPIs.',
                    lessons: [
                        {
                            lessonId: 'les_psg_1',
                            title: 'North Star Metrics in EdTech',
                            order: 1,
                            contentType: 'video',
                            videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
                            textContent: '',
                            durationMinutes: 10,
                            isFreePreview: true
                        }
                    ]
                },
                {
                    chapterId: 'ch_psg_2',
                    title: 'Retention & Linear Momentum',
                    order: 2,
                    summary: 'Turn first-lesson curiosity into 100% completion.',
                    lessons: [
                        {
                            lessonId: 'les_psg_2',
                            title: 'Why Auto-Resume Boosts Course Completion',
                            order: 1,
                            contentType: 'article',
                            videoUrl: '',
                            textContent:
                                '# Reducing Friction\n\nDropping returning learners directly onto their last incomplete lesson removes decision fatigue and preserves momentum.',
                            durationMinutes: 8,
                            isFreePreview: false
                        }
                    ]
                },
                {
                    chapterId: 'ch_psg_3',
                    title: 'Certification Capstone',
                    order: 3,
                    summary: 'Validate your strategic mastery.',
                    lessons: [
                        {
                            lessonId: 'les_psg_3',
                            title: 'Final Strategy Assessment',
                            order: 1,
                            contentType: 'quiz',
                            videoUrl: '',
                            textContent: 'Pass this quiz with 80%+ to finish the course.',
                            durationMinutes: 10,
                            isFreePreview: false,
                            quiz: {
                                passingScorePercentage: 80,
                                maxAttemptsAllowed: 3,
                                questions: [
                                    {
                                        questionId: 'q_psg_1',
                                        questionText: 'What reduces friction most when learners return to an unfinished course?',
                                        options: [
                                            'Auto-resuming on the last incomplete lesson',
                                            'Requiring re-enrollment',
                                            'Resetting progress to 0%'
                                        ],
                                        correctOptionIndex: 0,
                                        explanation: 'Auto-resume brings learners straight back into active flow.'
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ];

    return { users, courses };
}

/**
 * Populate MongoDB idempotently with demo users, multi-chapter courses, enrollments,
 * progress states, quiz submissions, and an earned certificate.
 */
async function seedDatabase({ reset = false } = {}) {
    await connectDB();

    if (reset) {
        await Promise.all([
            User.deleteMany({ email: { $in: ['elena@luma.dev', 'alex@luma.dev', 'maya@luma.dev'] } }),
            Course.deleteMany({
                slug: {
                    $in: [
                        'modern-frontend-foundations',
                        'ui-design-systems-scale',
                        'product-strategy-growth'
                    ]
                }
            })
        ]);
    }

    const { users, courses } = getSeedDataset();
    const userMap = {};

    for (const u of users) {
        let existing = await User.findOne({ email: u.email });
        if (!existing) {
            existing = await User.create(u);
        }
        userMap[u.email] = existing;
    }

    const instructor = userMap['elena@luma.dev'];
    const alex = userMap['alex@luma.dev'];
    const maya = userMap['maya@luma.dev'];

    const courseMap = {};
    for (const c of courses) {
        let existingCourse = await Course.findOne({ slug: c.slug });
        if (!existingCourse) {
            existingCourse = await Course.create({
                ...c,
                instructorId: instructor._id
            });
        }
        courseMap[c.slug] = existingCourse;
    }

    const mff = courseMap['modern-frontend-foundations'];
    const uds = courseMap['ui-design-systems-scale'];
    const psg = courseMap['product-strategy-growth'];

    // Alex: active mid-progress in Modern Frontend (2/6 completed -> 33%), just started UI Design Systems (0%)
    await Enrollment.findOneAndUpdate(
        { studentId: alex._id, courseId: mff._id },
        {
            $setOnInsert: {
                studentId: alex._id,
                courseId: mff._id,
                status: 'active',
                enrolledAt: new Date(Date.now() - 4 * 86400000),
                lastAccessedAt: new Date()
            }
        },
        { upsert: true, new: true }
    );

    await Progress.findOneAndUpdate(
        { studentId: alex._id, courseId: mff._id },
        {
            $setOnInsert: {
                studentId: alex._id,
                courseId: mff._id,
                completedLessons: [
                    { lessonId: 'les_mff_1', completedAt: new Date(Date.now() - 3 * 86400000) },
                    { lessonId: 'les_mff_2', completedAt: new Date(Date.now() - 2 * 86400000) }
                ],
                currentLessonId: 'les_mff_3',
                percentage: 33,
                isCompleted: false
            }
        },
        { upsert: true, new: true }
    );

    await Enrollment.findOneAndUpdate(
        { studentId: alex._id, courseId: uds._id },
        {
            $setOnInsert: {
                studentId: alex._id,
                courseId: uds._id,
                status: 'active',
                enrolledAt: new Date(Date.now() - 86400000),
                lastAccessedAt: new Date(Date.now() - 3600000)
            }
        },
        { upsert: true, new: true }
    );

    // Maya: 100% completed Product Strategy & Growth with passed quiz & issued Certificate
    await Enrollment.findOneAndUpdate(
        { studentId: maya._id, courseId: psg._id },
        {
            $set: {
                studentId: maya._id,
                courseId: psg._id,
                status: 'completed',
                lastAccessedAt: new Date()
            },
            $setOnInsert: {
                enrolledAt: new Date(Date.now() - 7 * 86400000)
            }
        },
        { upsert: true, new: true }
    );

    await Progress.findOneAndUpdate(
        { studentId: maya._id, courseId: psg._id },
        {
            $set: {
                studentId: maya._id,
                courseId: psg._id,
                completedLessons: [
                    { lessonId: 'les_psg_1', completedAt: new Date(Date.now() - 5 * 86400000) },
                    { lessonId: 'les_psg_2', completedAt: new Date(Date.now() - 3 * 86400000) },
                    { lessonId: 'les_psg_3', completedAt: new Date(Date.now() - 86400000) }
                ],
                currentLessonId: 'les_psg_3',
                percentage: 100,
                isCompleted: true
            }
        },
        { upsert: true, new: true }
    );

    await QuizSubmission.findOneAndUpdate(
        { studentId: maya._id, courseId: psg._id, lessonId: 'les_psg_3', attemptNumber: 1 },
        {
            $setOnInsert: {
                studentId: maya._id,
                courseId: psg._id,
                lessonId: 'les_psg_3',
                answers: [{ questionId: 'q_psg_1', selectedOptionIndex: 0, isCorrect: true }],
                scorePercentage: 100,
                correctCount: 1,
                totalQuestions: 1,
                passed: true,
                attemptNumber: 1,
                submittedAt: new Date(Date.now() - 86400000)
            }
        },
        { upsert: true, new: true }
    );

    const certResult = await issueCertificateForCourse({
        user: maya,
        courseId: psg._id.toString(),
        forceVerifiedComplete: true
    });

    console.log('\n=== Axlero LMS Core Baseline Seed Complete ===');
    console.log(`Instructor: elena@luma.dev / Instructor@123`);
    console.log(`Student (33% progress): alex@luma.dev / Student@123`);
    console.log(`Student (100% + Cert): maya@luma.dev / Student@123 | CertID: ${certResult.certificate?.certificateId}`);
    console.log(`Published Courses Seeded: ${courses.length}\n`);

    await mongoose.connection.close();
}

if (require.main === module) {
    const resetFlag = process.argv.includes('--reset');
    seedDatabase({ reset: resetFlag })
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('Seed Error:', err);
            process.exit(1);
        });
}

module.exports = {
    getSeedDataset,
    seedDatabase
};
