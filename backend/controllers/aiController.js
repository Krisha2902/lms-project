const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { askLessonTutor, generateQuizFromContent } = require('../services/AIService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

/**
 * Context-Aware "Ask Luma AI" Lesson Tutor grounded in active lesson & course syllabus.
 * POST /api/ai/tutor/:courseId/lessons/:lessonId
 */
const askAiLessonTutor = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { question, videoTimestamp } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const cleanQuestion = typeof question === 'string' ? question.trim() : '';
        if (cleanQuestion.length < 3) {
            return sendError(res, 400, 'Please enter a specific question (at least 3 characters)');
        }

        const course = await Course.findById(courseId)
            .select('title subtitle description instructorId chapters')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        let targetChapter = null;
        let targetLesson = null;
        for (const ch of course.chapters || []) {
            const found = (ch.lessons || []).find((l) => l.lessonId === lessonId);
            if (found) {
                targetChapter = ch;
                targetLesson = found;
                break;
            }
        }

        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this course');
        }

        const isOwnerOrAdmin =
            req.user.role === 'admin' ||
            (course.instructorId && course.instructorId.toString() === req.user._id.toString());

        if (!isOwnerOrAdmin && !targetLesson.isFreePreview) {
            const enrollment = await Enrollment.findOne({
                studentId: req.user._id,
                courseId,
                status: { $in: ['active', 'completed'] }
            }).lean();

            if (!enrollment) {
                return sendError(
                    res,
                    403,
                    'Access Denied: Enroll in this course to use Ask Luma AI for locked lessons'
                );
            }
        }

        const tutorResult = await askLessonTutor({
            course,
            chapter: targetChapter,
            lesson: targetLesson,
            question: cleanQuestion,
            videoTimestamp
        });

        return sendSuccess(res, 200, 'Luma AI tutor response generated', tutorResult);
    } catch (error) {
        return sendError(res, 500, 'Failed to generate AI tutor response', error);
    }
};

/**
 * 1-Click Instructor AI Quiz Generator from pasted lesson notes / transcript.
 * POST /api/ai/generate-quiz
 */
const generateInstructorQuiz = async (req, res) => {
    try {
        const {
            lessonTitle,
            sourceText,
            questionCount,
            passingScorePercentage,
            maxAttemptsAllowed
        } = req.body || {};

        const cleanSource = typeof sourceText === 'string' ? sourceText.trim() : '';
        if (cleanSource.length < 20) {
            return sendError(
                res,
                400,
                'Please paste at least 20 characters of lesson notes or transcript to generate questions'
            );
        }

        const result = await generateQuizFromContent({
            lessonTitle: typeof lessonTitle === 'string' && lessonTitle.trim() ? lessonTitle.trim() : 'Module Quiz',
            sourceText: cleanSource,
            questionCount,
            passingScorePercentage,
            maxAttemptsAllowed
        });

        return sendSuccess(res, 200, 'Quiz questions generated successfully', {
            quiz: result.quiz,
            provider: result.provider,
            generatedCount: result.quiz?.questions?.length || 0
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to generate AI quiz', error);
    }
};

module.exports = {
    askAiLessonTutor,
    generateInstructorQuiz
};
