const {
    completeLesson,
    getCourseProgress,
    setCurrentLesson
} = require('../services/ProgressService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

/**
 * Mark a lesson as completed linearly and recalculate overall course percentage.
 * POST /api/progress/complete-lesson
 */
const markLessonComplete = async (req, res) => {
    try {
        const { courseId, lessonId } = req.body || {};

        const result = await completeLesson({
            user: req.user,
            courseId,
            lessonId
        });

        const message = result.alreadyCompleted
            ? 'Lesson already completed'
            : result.progress.isCompleted
            ? 'Course completed! 100% progress recorded.'
            : 'Lesson marked as complete';

        return sendSuccess(res, 200, message, result);
    } catch (error) {
        if (error.statusCode) {
            return sendError(
                res,
                error.statusCode,
                error.message,
                error.missingLessonId ? { missingLessonId: error.missingLessonId } : null
            );
        }
        return sendError(res, 500, 'Failed to update lesson progress', error);
    }
};

/**
 * Fetch student progress summary for a single course.
 * GET /api/progress/:courseId
 */
const fetchCourseProgress = async (req, res) => {
    try {
        const { courseId } = req.params;
        const progress = await getCourseProgress({
            user: req.user,
            courseId
        });

        return sendSuccess(res, 200, 'Course progress retrieved successfully', {
            progress
        });
    } catch (error) {
        if (error.statusCode) {
            return sendError(res, error.statusCode, error.message);
        }
        return sendError(res, 500, 'Failed to retrieve course progress', error);
    }
};

/**
 * Persist student's active lesson cursor for auto-resume (< 150ms).
 * PATCH /api/progress/current-lesson
 */
const updateCurrentLesson = async (req, res) => {
    try {
        const { courseId, lessonId } = req.body || {};
        const result = await setCurrentLesson({
            user: req.user,
            courseId,
            lessonId
        });

        return sendSuccess(res, 200, 'Active lesson synced', result);
    } catch (error) {
        if (error.statusCode) {
            return sendError(res, error.statusCode, error.message);
        }
        return sendError(res, 500, 'Failed to sync active lesson', error);
    }
};

module.exports = {
    markLessonComplete,
    fetchCourseProgress,
    updateCurrentLesson
};
