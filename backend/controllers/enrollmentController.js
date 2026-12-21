const mongoose = require('mongoose');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const { flattenCourseLessons, resolveResumeLessonId } = require('../services/ProgressService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

// Enroll logged-in student in a course (Idempotent: prevents duplicate enrollments)
const enrollInCourse = async (req, res) => {
    try {
        const { courseId } = req.params;
        const studentId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        // Verify that course exists
        const course = await Course.findById(courseId).select('title price isPublished').lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        // Check if student is already enrolled (Idempotency)
        let enrollment = await Enrollment.findOne({ studentId, courseId });

        if (enrollment) {
            return sendSuccess(res, 200, 'Already enrolled in this course', {
                enrollment,
                isNew: false
            });
        }

        // Create new enrollment
        enrollment = await Enrollment.create({
            studentId,
            courseId,
            status: 'active',
            enrolledAt: new Date(),
            lastAccessedAt: new Date()
        });

        return sendSuccess(res, 201, 'Successfully enrolled in course', {
            enrollment,
            isNew: true
        });
    } catch (error) {
        // Handle MongoDB E11000 duplicate key error gracefully
        if (error.code === 11000) {
            const existing = await Enrollment.findOne({
                studentId: req.user._id,
                courseId: req.params.courseId
            });
            return sendSuccess(res, 200, 'Already enrolled in this course', {
                enrollment: existing,
                isNew: false
            });
        }
        return sendError(res, 500, error.message || 'Failed to enroll in course', error);
    }
};

// Get all courses enrolled by the logged-in student (< 200ms latency)
const getMyEnrolledCourses = async (req, res) => {
    try {
        const studentId = req.user._id;

        const enrollments = await Enrollment.find({
            studentId,
            status: { $in: ['active', 'completed'] }
        })
            .populate({
                path: 'courseId',
                select: 'title slug subtitle category level thumbnailUrl price instructorId chapters.chapterId chapters.title chapters.lessons.lessonId chapters.lessons.title chapters.lessons.durationMinutes'
            })
            .sort({ lastAccessedAt: -1 })
            .lean();

        const ProgressModel = mongoose.models.Progress;
        let progressMap = {};

        if (ProgressModel && enrollments.length > 0) {
            const courseIds = enrollments
                .map((e) => e.courseId?._id)
                .filter(Boolean);
            const records = await ProgressModel.find({
                studentId,
                courseId: { $in: courseIds }
            })
                .select('courseId percentage completedLessons currentLessonId isCompleted')
                .lean();

            progressMap = records.reduce((acc, rec) => {
                acc[rec.courseId.toString()] = rec;
                return acc;
            }, {});
        }

        const enrichedEnrollments = enrollments
            .filter((e) => e.courseId)
            .map((enrollment) => {
                const course = enrollment.courseId;
                const chapters = course.chapters || [];
                const totalLessons = chapters.reduce(
                    (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
                    0
                );
                const totalDurationMinutes = chapters.reduce(
                    (sum, ch) =>
                        sum +
                        (ch.lessons || []).reduce(
                            (lSum, les) => lSum + (Number(les.durationMinutes) || 0),
                            0
                        ),
                    0
                );

                const prog = progressMap[course._id.toString()];
                const flatLessons = flattenCourseLessons(course);
                const resumeLessonId = resolveResumeLessonId(
                    flatLessons,
                    prog?.completedLessons || [],
                    prog?.currentLessonId || null
                );
                const progressPercentage = prog
                    ? Math.round(prog.percentage || 0)
                    : enrollment.status === 'completed'
                    ? 100
                    : 0;

                return {
                    ...enrollment,
                    courseId: {
                        _id: course._id,
                        title: course.title,
                        slug: course.slug,
                        subtitle: course.subtitle,
                        category: course.category,
                        level: course.level,
                        thumbnailUrl: course.thumbnailUrl,
                        price: course.price,
                        chapterCount: chapters.length,
                        lessonCount: totalLessons,
                        totalDurationMinutes
                    },
                    progress: {
                        percentage: progressPercentage,
                        completedCount: prog?.completedLessons?.length || 0,
                        currentLessonId: prog?.currentLessonId || resumeLessonId,
                        resumeLessonId,
                        isCompleted: Boolean(prog?.isCompleted || enrollment.status === 'completed')
                    }
                };
            });

        return sendSuccess(res, 200, 'Enrolled courses retrieved successfully', {
            count: enrichedEnrollments.length,
            enrollments: enrichedEnrollments
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch enrolled courses', error);
    }
};

// Check if the logged-in student is enrolled in a specific course
const checkEnrollmentStatus = async (req, res) => {
    try {
        const { courseId } = req.params;
        const studentId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const enrollment = await Enrollment.findOne({
            studentId,
            courseId,
            status: { $in: ['active', 'completed'] }
        })
            .select('status enrolledAt lastAccessedAt')
            .lean();

        return sendSuccess(res, 200, 'Enrollment status checked', {
            isEnrolled: !!enrollment,
            status: enrollment ? enrollment.status : null,
            enrollment
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to check enrollment status', error);
    }
};

// Get classroom syllabus & initial state for an enrolled student (or course instructor/admin)
const getClassroomCourse = async (req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(courseId)
            .select('title slug subtitle category level instructorId isPublished chapters')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        const isOwnerOrAdmin =
            req.user.role === 'admin' ||
            (course.instructorId && course.instructorId.toString() === userId.toString());

        let enrollment = null;
        if (!isOwnerOrAdmin) {
            enrollment = await Enrollment.findOneAndUpdate(
                {
                    studentId: userId,
                    courseId,
                    status: { $in: ['active', 'completed'] }
                },
                { $set: { lastAccessedAt: new Date() } },
                { new: true }
            )
                .select('status enrolledAt lastAccessedAt')
                .lean();

            if (!enrollment) {
                return sendError(
                    res,
                    403,
                    'Access Denied: You must enroll in this course to open the classroom'
                );
            }
        }

        // Load Progress if Day 14 Progress model is registered
        const ProgressModel = mongoose.models.Progress;
        const flatLessons = flattenCourseLessons(course);
        let progressData = {
            completedLessonIds: [],
            currentLessonId: flatLessons[0]?.lessonId || null,
            resumeLessonId: flatLessons[0]?.lessonId || null,
            percentage: enrollment?.status === 'completed' ? 100 : 0,
            isCompleted: enrollment?.status === 'completed'
        };

        if (ProgressModel) {
            const prog = await ProgressModel.findOne({ studentId: userId, courseId })
                .select('completedLessons currentLessonId percentage isCompleted')
                .lean();
            if (prog) {
                const completedLessonIds = (prog.completedLessons || []).map(
                    (item) => item.lessonId || item
                );
                const resumeLessonId = resolveResumeLessonId(
                    flatLessons,
                    completedLessonIds,
                    prog.currentLessonId || null
                );
                progressData = {
                    completedLessonIds,
                    currentLessonId: prog.currentLessonId || resumeLessonId,
                    resumeLessonId,
                    percentage: Math.round(prog.percentage || 0),
                    isCompleted: Boolean(prog.isCompleted)
                };
            }
        }

        // Strip raw lesson assets from syllabus payload (delivered via gated lesson content route)
        const sanitizedChapters = (course.chapters || []).map((ch) => ({
            chapterId: ch.chapterId,
            title: ch.title,
            order: ch.order,
            summary: ch.summary,
            lessons: (ch.lessons || []).map((les) => ({
                lessonId: les.lessonId,
                title: les.title,
                order: les.order,
                contentType: les.contentType || 'video',
                durationMinutes: les.durationMinutes || 10,
                isFreePreview: Boolean(les.isFreePreview),
                quizQuestionCount: les.quiz?.questions?.length || 0
            }))
        }));

        return sendSuccess(res, 200, 'Classroom loaded successfully', {
            course: {
                _id: course._id,
                title: course.title,
                slug: course.slug,
                subtitle: course.subtitle,
                category: course.category,
                level: course.level,
                chapters: sanitizedChapters
            },
            enrollment,
            progress: progressData
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to load classroom environment', error);
    }
};

module.exports = {
    enrollInCourse,
    getMyEnrolledCourses,
    checkEnrollmentStatus,
    getClassroomCourse
};
