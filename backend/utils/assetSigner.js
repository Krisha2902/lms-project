const jwt = require('jsonwebtoken');
const { redactQuizAnswers } = require('./quizValidator');

const DEFAULT_ASSET_TTL_SECONDS = 15 * 60; // 15 minutes

/**
 * Determine whether a video URL points to an external iframe embed provider
 * (YouTube or Vimeo) rather than a direct media file stream.
 */
function isEmbedVideoUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const trimmed = rawUrl.trim();
    return (
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/i.test(trimmed) ||
        /(?:vimeo\.com\/|player\.vimeo\.com\/video\/)(\d+)/i.test(trimmed)
    );
}

/**
 * Normalize YouTube/Vimeo links into iframe-safe embed URLs.
 */
function toEmbedUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    const trimmed = rawUrl.trim();

    const ytMatch = trimmed.match(
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/i
    );
    if (ytMatch && ytMatch[1]) {
        return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
    }

    const vimeoMatch = trimmed.match(/(?:vimeo\.com\/|player\.vimeo\.com\/video\/)(\d+)/i);
    if (vimeoMatch && vimeoMatch[1]) {
        return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
    }

    return trimmed;
}

/**
 * Generate a short-lived signed JWT scoped to a specific course, lesson, and user.
 */
function signLessonAssetToken({
    courseId,
    lessonId,
    userId = null,
    accessType = 'active_enrollment',
    ttlSeconds = DEFAULT_ASSET_TTL_SECONDS
}) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET is not configured for signed asset delivery');
    }

    const safeTtl = Number.isFinite(Number(ttlSeconds)) && Number(ttlSeconds) > 0
        ? Math.floor(Number(ttlSeconds))
        : DEFAULT_ASSET_TTL_SECONDS;

    const payload = {
        purpose: 'lesson_asset',
        courseId: String(courseId),
        lessonId: String(lessonId),
        userId: userId ? String(userId) : 'guest_preview',
        accessType
    };

    const signedToken = jwt.sign(payload, secret, { expiresIn: safeTtl });
    const expiresAt = new Date(Date.now() + safeTtl * 1000).toISOString();

    return {
        signedToken,
        expiresAt,
        ttlSeconds: safeTtl
    };
}

/**
 * Verify a signed lesson asset token and confirm it matches the requested course and lesson.
 */
function verifyLessonAssetToken(token, expectedCourseId, expectedLessonId) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        const err = new Error('Server asset signing secret is not configured');
        err.statusCode = 500;
        throw err;
    }

    let decoded;
    try {
        decoded = jwt.verify(token, secret);
    } catch (jwtErr) {
        const err = new Error(
            jwtErr.name === 'TokenExpiredError'
                ? 'Signed asset stream link has expired. Refresh the lesson to obtain a new link.'
                : 'Invalid or tampered asset stream token.'
        );
        err.statusCode = 401;
        throw err;
    }

    if (
        !decoded ||
        decoded.purpose !== 'lesson_asset' ||
        String(decoded.courseId) !== String(expectedCourseId) ||
        String(decoded.lessonId) !== String(expectedLessonId)
    ) {
        const err = new Error('Asset stream token is not authorized for this lesson.');
        err.statusCode = 403;
        throw err;
    }

    return decoded;
}

/**
 * Redact raw video URLs and article text from locked lessons in public course payloads.
 */
function redactCourseAssets(course) {
    if (!course || !Array.isArray(course.chapters)) {
        return course;
    }

    return {
        ...course,
        chapters: course.chapters.map((chapter) => ({
            ...chapter,
            lessons: Array.isArray(chapter.lessons)
                ? chapter.lessons.map((lesson) => {
                      const isPreview = Boolean(lesson.isFreePreview);
                      if (isPreview) {
                          return {
                              ...lesson,
                              quiz: lesson.quiz ? redactQuizAnswers(lesson.quiz) : null,
                              isLocked: false
                          };
                      }
                      return {
                          ...lesson,
                          videoUrl: null,
                          textContent: null,
                          quiz: null,
                          isLocked: true
                      };
                  })
                : []
        }))
    };
}

module.exports = {
    DEFAULT_ASSET_TTL_SECONDS,
    isEmbedVideoUrl,
    toEmbedUrl,
    signLessonAssetToken,
    verifyLessonAssetToken,
    redactCourseAssets
};
