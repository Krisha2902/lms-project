const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { sendSuccess, sendError } = require('../utils/apiResponse');
const {
    isEmbedVideoUrl,
    toEmbedUrl,
    signLessonAssetToken,
    verifyLessonAssetToken,
    redactCourseAssets
} = require('../utils/assetSigner');
const { redactQuizAnswers } = require('../utils/quizValidator');

// Get all published courses (public endpoint, lean & fast for < 200ms SLA)
const getAllPublishedCourses = async (req, res) => {
    try {
        const { category, level } = req.query;
        const filter = { isPublished: true };

        if (category) filter.category = category;
        if (level) filter.level = level;

        // Projection: exclude heavy text contents for listing speed
        const courses = await Course.find(filter)
            .select('title slug subtitle category level price thumbnailUrl instructorId chapters.title chapters.order chapters.lessons.title chapters.lessons.durationMinutes chapters.lessons.isFreePreview')
            .populate('instructorId', 'name avatar')
            .lean();

        return sendSuccess(res, 200, 'Courses retrieved successfully', {
            count: courses.length,
            courses
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch courses', error);
    }
};

// Get single course by slug
const getCourseBySlug = async (req, res) => {
    try {
        const { slug } = req.params;

        const course = await Course.findOne({ slug })
            .populate('instructorId', 'name avatar email')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        // Redact locked lesson assets (videoUrl & textContent) for public/non-enrolled responses
        const safeCourse = redactCourseAssets(course);

        return sendSuccess(res, 200, 'Course details retrieved successfully', { course: safeCourse });
    } catch (error) {
        return sendError(res, 500, 'Failed to retrieve course', error);
    }
};

// Create a new course (Instructor/Admin only - uses verified req.user._id)
const createCourse = async (req, res) => {
    try {
        const {
            title,
            subtitle,
            description,
            category,
            level,
            language,
            price,
            thumbnailUrl
        } = req.body;

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        const cleanDesc = typeof description === 'string' ? description.trim() : '';
        const cleanCategory = typeof category === 'string' ? category.trim() : '';

        if (!cleanTitle || !cleanDesc || !cleanCategory) {
            return sendError(res, 400, 'Please provide title, description, and category');
        }

        if (cleanTitle.length < 3) {
            return sendError(res, 400, 'Course title must be at least 3 characters long');
        }

        if (cleanDesc.length < 10) {
            return sendError(res, 400, 'Course description must be at least 10 characters long');
        }

        const parsedPrice = price === undefined || price === '' ? 0 : Number(price);
        if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
            return sendError(res, 400, 'Price must be a valid non-negative number');
        }

        if (level && !['Beginner', 'Intermediate', 'Advanced'].includes(level)) {
            return sendError(res, 400, 'Level must be Beginner, Intermediate, or Advanced');
        }

        if (
            thumbnailUrl &&
            typeof thumbnailUrl === 'string' &&
            thumbnailUrl.trim() !== '' &&
            !/^(https?:\/\/|data:image\/)/i.test(thumbnailUrl.trim())
        ) {
            return sendError(res, 400, 'Thumbnail must be a valid http(s) URL or uploaded image');
        }

        const course = await Course.create({
            title: cleanTitle,
            subtitle: typeof subtitle === 'string' ? subtitle.trim() : '',
            description: cleanDesc,
            category: cleanCategory,
            level: level || 'Beginner',
            language: typeof language === 'string' && language.trim() ? language.trim() : 'English',
            price: parsedPrice,
            thumbnailUrl: typeof thumbnailUrl === 'string' ? thumbnailUrl.trim() : '',
            instructorId: req.user._id,
            chapters: []
        });

        return sendSuccess(res, 201, 'Course created successfully as draft', { course });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMsg = Object.values(error.errors)[0]?.message || 'Course validation failed';
            return sendError(res, 400, firstMsg, error);
        }
        return sendError(res, 500, error.message || 'Course creation failed', error);
    }
};

// Get single authored course by ID (Instructor owner or Admin only)
const getInstructorCourseById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(id).lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        if (
            req.user.role !== 'admin' &&
            course.instructorId.toString() !== req.user._id.toString()
        ) {
            return sendError(res, 403, 'Access Denied: You do not own this course');
        }

        return sendSuccess(res, 200, 'Course retrieved successfully', { course });
    } catch (error) {
        return sendError(res, 500, 'Failed to retrieve course', error);
    }
};

// Get all courses authored by the logged-in instructor with dashboard stats
const getInstructorCourses = async (req, res) => {
    try {
        const courses = await Course.find({ instructorId: req.user._id })
            .select('title slug subtitle category level price thumbnailUrl isPublished createdAt updatedAt chapters')
            .sort({ updatedAt: -1 })
            .lean();

        const courseIds = courses.map((c) => c._id);

        // Aggregate active/completed enrollments per course in a single fast query
        let enrollmentCountsMap = {};
        if (courseIds.length > 0) {
            const counts = await Enrollment.aggregate([
                {
                    $match: {
                        courseId: { $in: courseIds },
                        status: { $in: ['active', 'completed'] }
                    }
                },
                {
                    $group: {
                        _id: '$courseId',
                        studentCount: { $sum: 1 }
                    }
                }
            ]);

            enrollmentCountsMap = counts.reduce((acc, item) => {
                acc[item._id.toString()] = item.studentCount;
                return acc;
            }, {});
        }

        let totalStudents = 0;
        let totalRevenue = 0;
        let publishedCount = 0;

        const enrichedCourses = courses.map((course) => {
            const enrolledStudents = enrollmentCountsMap[course._id.toString()] || 0;
            const totalLessons = (course.chapters || []).reduce(
                (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
                0
            );

            totalStudents += enrolledStudents;
            totalRevenue += enrolledStudents * (course.price || 0);
            if (course.isPublished) publishedCount += 1;

            return {
                ...course,
                enrolledStudents,
                chapterCount: course.chapters ? course.chapters.length : 0,
                lessonCount: totalLessons
            };
        });

        return sendSuccess(res, 200, 'Instructor courses retrieved successfully', {
            count: enrichedCourses.length,
            stats: {
                totalCourses: enrichedCourses.length,
                publishedCourses: publishedCount,
                draftCourses: enrichedCourses.length - publishedCount,
                activeStudents: totalStudents,
                totalRevenue
            },
            courses: enrichedCourses
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to retrieve instructor courses', error);
    }
};

// Toggle publish status of a course (Instructor owner or Admin only)
const toggleCoursePublish = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(id).select('title instructorId isPublished chapters');
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        // Verify course ownership (admins bypass ownership check)
        if (
            req.user.role !== 'admin' &&
            course.instructorId.toString() !== req.user._id.toString()
        ) {
            return sendError(
                res,
                403,
                'Access Denied: You can only publish or unpublish your own courses'
            );
        }

        const nextStatus =
            typeof req.body?.isPublished === 'boolean'
                ? req.body.isPublished
                : !course.isPublished;

        // Publish Readiness Guard: prevent publishing an empty course with 0 lessons
        if (nextStatus === true) {
            const chapters = course.chapters || [];
            const totalLessons = chapters.reduce(
                (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
                0
            );
            if (chapters.length === 0 || totalLessons === 0) {
                return sendError(
                    res,
                    400,
                    'Cannot publish an empty course. Add at least 1 chapter and 1 lesson first.'
                );
            }
        }

        const updatedCourse = await Course.findByIdAndUpdate(
            id,
            { $set: { isPublished: nextStatus } },
            { new: true }
        )
            .select('title slug category level price isPublished updatedAt')
            .lean();

        return sendSuccess(
            res,
            200,
            nextStatus
                ? 'Course published successfully'
                : 'Course moved back to draft',
            { course: updatedCourse }
        );
    } catch (error) {
        return sendError(res, 500, 'Failed to toggle course publish status', error);
    }
};

// Get protected lesson content (Video URL / Text) - Protected by checkEnrollment middleware
const getLessonContent = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(courseId).select('title chapters').lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        let targetLesson = null;
        let chapterTitle = '';

        for (const chapter of course.chapters) {
            const found = chapter.lessons.find((l) => l.lessonId === lessonId);
            if (found) {
                targetLesson = found;
                chapterTitle = chapter.title;
                break;
            }
        }

        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this course');
        }

        const accessGrantedVia = req.isFreePreview ? 'free_preview' : 'active_enrollment';
        let playback = null;

        if (targetLesson.contentType === 'video') {
            const rawVideoUrl = targetLesson.videoUrl || 'https://www.w3schools.com/html/mov_bbb.mp4';
            const isEmbed = isEmbedVideoUrl(rawVideoUrl);
            const { signedToken, expiresAt, ttlSeconds } = signLessonAssetToken({
                courseId,
                lessonId,
                userId: req.user?._id || null,
                accessType: accessGrantedVia
            });

            playback = {
                streamUrl: `/api/courses/${courseId}/lessons/${lessonId}/stream?token=${encodeURIComponent(signedToken)}`,
                signedToken,
                expiresAt,
                ttlSeconds,
                isEmbed,
                tokenType: 'HMAC-JWT-15M'
            };
        }

        res.setHeader('Cache-Control', 'no-store, private');

        return sendSuccess(res, 200, 'Lesson content accessed securely', {
            courseId,
            courseTitle: course.title,
            chapterTitle,
            lesson: {
                lessonId: targetLesson.lessonId,
                title: targetLesson.title,
                contentType: targetLesson.contentType,
                // Raw storage/provider URL is never exposed directly; clients consume playback.streamUrl
                videoUrl: null,
                textContent: targetLesson.textContent,
                quiz:
                    targetLesson.contentType === 'quiz' && targetLesson.quiz
                        ? redactQuizAnswers(targetLesson.quiz)
                        : null,
                durationMinutes: targetLesson.durationMinutes,
                isFreePreview: targetLesson.isFreePreview,
                assetProtected: true,
                playback
            },
            accessGrantedVia
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch lesson content', error);
    }
};

// Resolve or stream a lesson video via a short-lived signed token
const streamLessonAsset = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { token, resolve } = req.query;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        if (!token || typeof token !== 'string') {
            return sendError(res, 401, 'Missing signed asset stream token');
        }

        let decoded;
        try {
            decoded = verifyLessonAssetToken(token, courseId, lessonId);
        } catch (tokenError) {
            return sendError(res, tokenError.statusCode || 401, tokenError.message);
        }

        const course = await Course.findById(courseId).select('chapters').lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        let targetLesson = null;
        for (const chapter of course.chapters || []) {
            const found = (chapter.lessons || []).find((l) => l.lessonId === lessonId);
            if (found) {
                targetLesson = found;
                break;
            }
        }

        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this course');
        }

        const rawVideoUrl = targetLesson.videoUrl || 'https://www.w3schools.com/html/mov_bbb.mp4';
        const isEmbed = isEmbedVideoUrl(rawVideoUrl);
        const resolvedTarget = isEmbed ? toEmbedUrl(rawVideoUrl) : rawVideoUrl;

        res.setHeader('Cache-Control', 'no-store, private');

        if (resolve === '1') {
            return sendSuccess(res, 200, 'Signed stream source resolved', {
                streamSource: resolvedTarget,
                isEmbed,
                expiresAt: decoded.exp ? new Date(decoded.exp * 1000).toISOString() : null
            });
        }

        return res.redirect(302, resolvedTarget);
    } catch (error) {
        return sendError(res, 500, 'Failed to stream lesson asset', error);
    }
};

module.exports = {
    getAllPublishedCourses,
    getCourseBySlug,
    createCourse,
    getInstructorCourses,
    getInstructorCourseById,
    toggleCoursePublish,
    getLessonContent,
    streamLessonAsset
};
