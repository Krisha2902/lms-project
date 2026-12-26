const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const CacheService = require('../services/CacheService');
const { sendSuccess, sendError } = require('../utils/apiResponse');
const {
    isEmbedVideoUrl,
    toEmbedUrl,
    signLessonAssetToken,
    verifyLessonAssetToken,
    redactCourseAssets
} = require('../utils/assetSigner');
const { redactQuizAnswers } = require('../utils/quizValidator');

const LISTING_PROJECTION =
    'title slug subtitle description category level price tags averageRating ratingsCount thumbnailUrl instructorId createdAt chapters.title chapters.order chapters.lessons.title chapters.lessons.durationMinutes chapters.lessons.isFreePreview';

function computeCourseSummaryMetrics(course) {
    let totalDurationMinutes = 0;
    let lessonCount = 0;
    for (const ch of course.chapters || []) {
        for (const les of ch.lessons || []) {
            lessonCount += 1;
            totalDurationMinutes += Number(les.durationMinutes || 0);
        }
    }
    return {
        ...course,
        lessonCount,
        totalDurationMinutes
    };
}

function scoreSearchMatch(course, tokens) {
    if (!tokens.length) return 1;
    const title = String(course.title || '').toLowerCase();
    const subtitle = String(course.subtitle || '').toLowerCase();
    const category = String(course.category || '').toLowerCase();
    const description = String(course.description || '').toLowerCase();
    const tags = Array.isArray(course.tags) ? course.tags.join(' ').toLowerCase() : '';

    let totalScore = 0;
    for (const tok of tokens) {
        let tokenScore = 0;
        if (title.includes(tok)) tokenScore += title.startsWith(tok) ? 14 : 10;
        if (tags.includes(tok)) tokenScore += 6;
        if (category.includes(tok)) tokenScore += 5;
        if (subtitle.includes(tok)) tokenScore += 4;
        if (description.includes(tok)) tokenScore += 2;
        if (tokenScore === 0) return 0; // require every search token to match somewhere
        totalScore += tokenScore;
    }
    return totalScore;
}

// Get all published courses with Day 26 instant full-text search & Day 29 Redis/Memory cache
const getAllPublishedCourses = async (req, res) => {
    const startNs = performance.now();
    try {
        const {
            q,
            search,
            category,
            level,
            priceType,
            minDuration,
            maxDuration,
            sort
        } = req.query;

        const cacheKey = `courses:catalog:${JSON.stringify({
            q: q ?? search ?? '',
            category: category || 'all',
            level: level || 'all',
            priceType: priceType || 'all',
            minDuration: minDuration || '',
            maxDuration: maxDuration || '',
            sort: sort || ''
        })}`;

        const cached = await CacheService.get(cacheKey);
        if (cached) {
            const elapsedMs = Math.max(0.1, Number((performance.now() - startNs).toFixed(2)));
            res.setHeader('X-Cache', 'HIT');
            res.setHeader('X-Response-Time-Ms', String(elapsedMs));
            return sendSuccess(res, 200, 'Courses retrieved successfully', cached);
        }

        const filter = { isPublished: true };
        if (category && category !== 'all') filter.category = category;
        if (level && level !== 'all') filter.level = level;

        if (priceType === 'free') {
            filter.price = 0;
        } else if (priceType === 'paid') {
            filter.price = { $gt: 0 };
        }

        const rawQuery = typeof (q ?? search) === 'string' ? (q ?? search).trim() : '';

        // Fast MongoDB lean query (< 200ms SLA)
        const rawCourses = await Course.find(filter)
            .select(LISTING_PROJECTION)
            .populate('instructorId', 'name avatar')
            .lean();

        const tokens = rawQuery
            .toLowerCase()
            .split(/\s+/)
            .map((t) => t.trim())
            .filter(Boolean);

        const minDur = minDuration !== undefined && minDuration !== '' ? Number(minDuration) : null;
        const maxDur = maxDuration !== undefined && maxDuration !== '' ? Number(maxDuration) : null;

        let enriched = (rawCourses || []).map((course) => {
            const withMetrics = computeCourseSummaryMetrics(course);
            return {
                ...withMetrics,
                _relevance: scoreSearchMatch(withMetrics, tokens)
            };
        });

        if (tokens.length > 0) {
            enriched = enriched.filter((c) => c._relevance > 0);
        }

        if (minDur !== null && !Number.isNaN(minDur)) {
            enriched = enriched.filter((c) => c.totalDurationMinutes >= minDur);
        }
        if (maxDur !== null && !Number.isNaN(maxDur)) {
            enriched = enriched.filter((c) => c.totalDurationMinutes <= maxDur);
        }

        // Apply multi-criteria sorting
        const sortMode = sort || (tokens.length > 0 ? 'relevance' : 'newest');
        enriched.sort((a, b) => {
            if (sortMode === 'relevance' && tokens.length > 0 && b._relevance !== a._relevance) {
                return b._relevance - a._relevance;
            }
            if (sortMode === 'rating') {
                return (b.averageRating || 0) - (a.averageRating || 0) || (b.ratingsCount || 0) - (a.ratingsCount || 0);
            }
            if (sortMode === 'price_asc') {
                return (a.price || 0) - (b.price || 0);
            }
            if (sortMode === 'price_desc') {
                return (b.price || 0) - (a.price || 0);
            }
            if (sortMode === 'duration_asc') {
                return (a.totalDurationMinutes || 0) - (b.totalDurationMinutes || 0);
            }
            if (sortMode === 'duration_desc') {
                return (b.totalDurationMinutes || 0) - (a.totalDurationMinutes || 0);
            }
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });

        const cleanCourses = enriched.map(({ _relevance, ...rest }) => rest);
        const responseData = {
            count: cleanCourses.length,
            courses: cleanCourses
        };

        await CacheService.set(cacheKey, responseData, 120);
        const elapsedMs = Math.max(0.1, Number((performance.now() - startNs).toFixed(2)));
        res.setHeader('X-Cache', 'MISS');
        res.setHeader('X-Response-Time-Ms', String(elapsedMs));

        return sendSuccess(res, 200, 'Courses retrieved successfully', responseData);
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch courses', error);
    }
};

// GET /api/courses/suggestions?q=... -> Fast debounced autocomplete endpoint (cached)
const getCourseSearchSuggestions = async (req, res) => {
    const startNs = performance.now();
    try {
        const rawQuery = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
        if (rawQuery.length < 2) {
            return sendSuccess(res, 200, 'Suggestions retrieved', { suggestions: [] });
        }

        const cacheKey = `courses:suggestions:${rawQuery.toLowerCase()}`;
        const cached = await CacheService.get(cacheKey);
        if (cached) {
            res.setHeader('X-Cache', 'HIT');
            res.setHeader('X-Response-Time-Ms', String(Math.max(0.1, Number((performance.now() - startNs).toFixed(2)))));
            return sendSuccess(res, 200, 'Search suggestions retrieved', cached);
        }

        const courses = await Course.find({ isPublished: true })
            .select('title slug subtitle category level price tags averageRating ratingsCount')
            .lean();

        const tokens = rawQuery
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);

        const suggestions = (courses || [])
            .map((course) => ({
                ...course,
                _score: scoreSearchMatch(course, tokens)
            }))
            .filter((item) => item._score > 0)
            .sort((a, b) => b._score - a._score)
            .slice(0, 6)
            .map(({ _score, ...clean }) => clean);

        const payload = { suggestions };
        await CacheService.set(cacheKey, payload, 60);
        res.setHeader('X-Cache', 'MISS');
        res.setHeader('X-Response-Time-Ms', String(Math.max(0.1, Number((performance.now() - startNs).toFixed(2)))));

        return sendSuccess(res, 200, 'Search suggestions retrieved', payload);
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch course suggestions', error);
    }
};

// Get single course by slug (cached)
const getCourseBySlug = async (req, res) => {
    const startNs = performance.now();
    try {
        const { slug } = req.params;
        const cacheKey = `courses:slug:${String(slug || '').toLowerCase()}`;
        const cached = await CacheService.get(cacheKey);
        if (cached) {
            res.setHeader('X-Cache', 'HIT');
            res.setHeader('X-Response-Time-Ms', String(Math.max(0.1, Number((performance.now() - startNs).toFixed(2)))));
            return sendSuccess(res, 200, 'Course details retrieved successfully', cached);
        }

        const course = await Course.findOne({ slug })
            .populate('instructorId', 'name avatar email')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        // Redact locked lesson assets (videoUrl & textContent) for public/non-enrolled responses
        const safeCourse = redactCourseAssets(course);
        const payload = { course: safeCourse };
        await CacheService.set(cacheKey, payload, 120);
        res.setHeader('X-Cache', 'MISS');
        res.setHeader('X-Response-Time-Ms', String(Math.max(0.1, Number((performance.now() - startNs).toFixed(2)))));

        return sendSuccess(res, 200, 'Course details retrieved successfully', payload);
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
            tags,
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

        const normalizedTags = Array.isArray(tags)
            ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
            : typeof tags === 'string'
                ? tags
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .slice(0, 12)
                : [];

        const course = await Course.create({
            title: cleanTitle,
            subtitle: typeof subtitle === 'string' ? subtitle.trim() : '',
            description: cleanDesc,
            category: cleanCategory,
            level: level || 'Beginner',
            language: typeof language === 'string' && language.trim() ? language.trim() : 'English',
            tags: normalizedTags,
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

        await CacheService.invalidateCourseCatalogCache(updatedCourse?.slug || null);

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
                codePlayground: targetLesson.codePlayground?.enabled ? targetLesson.codePlayground : null,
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
    getCourseSearchSuggestions,
    getCourseBySlug,
    createCourse,
    getInstructorCourses,
    getInstructorCourseById,
    toggleCoursePublish,
    getLessonContent,
    streamLessonAsset
};
