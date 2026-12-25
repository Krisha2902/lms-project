const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const QuizSubmission = require('../models/QuizSubmission');
const { flattenCourseLessons, completeLesson } = require('../services/ProgressService');
const { dispatchNotification } = require('../services/RealtimeService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

/**
 * Evaluate a student's quiz answers strictly on the server without leaking answer keys.
 * Automatically triggers ProgressService.completeLesson when passed === true.
 * POST /api/quizzes/:courseId/lessons/:lessonId/submit
 */
const submitQuizAttempt = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { answers } = req.body || {};
        const studentId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        if (!Array.isArray(answers) || answers.length === 0) {
            return sendError(res, 400, 'Answers array is required to submit a quiz');
        }

        const course = await Course.findById(courseId)
            .select('title instructorId chapters')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        const isOwnerOrAdmin =
            req.user.role === 'admin' ||
            (course.instructorId && course.instructorId.toString() === studentId.toString());

        if (!isOwnerOrAdmin) {
            const enrollment = await Enrollment.findOne({
                studentId,
                courseId,
                status: { $in: ['active', 'completed'] }
            }).lean();

            if (!enrollment) {
                return sendError(
                    res,
                    403,
                    'Access Denied: You must be enrolled in this course to submit quizzes'
                );
            }
        }

        // Locate quiz lesson and confirm prerequisite linear order
        const flatLessons = flattenCourseLessons(course);
        const targetIndex = flatLessons.findIndex((l) => l.lessonId === lessonId);
        if (targetIndex === -1) {
            return sendError(res, 404, 'Lesson not found in this course');
        }

        let targetLesson = null;
        for (const ch of course.chapters || []) {
            const found = (ch.lessons || []).find((l) => l.lessonId === lessonId);
            if (found) {
                targetLesson = found;
                break;
            }
        }

        if (!targetLesson || targetLesson.contentType !== 'quiz') {
            return sendError(res, 400, 'This lesson is not configured as a quiz');
        }

        const questions = targetLesson.quiz?.questions || [];
        if (questions.length === 0) {
            return sendError(res, 400, 'This quiz does not have any questions configured yet');
        }

        // Linear prerequisite enforcement for non-owner students
        if (!isOwnerOrAdmin && targetIndex > 0) {
            const prog = await Progress.findOne({ studentId, courseId }).lean();
            const completedSet = new Set(
                (prog?.completedLessons || []).map((item) => item.lessonId || item)
            );
            for (let i = 0; i < targetIndex; i += 1) {
                const prereq = flatLessons[i];
                if (!completedSet.has(prereq.lessonId)) {
                    return sendError(
                        res,
                        400,
                        `Prerequisite incomplete: Complete "${prereq.title}" before attempting this quiz`
                    );
                }
            }
        }

        const passingScorePercentage = targetLesson.quiz?.passingScorePercentage ?? 80;
        const maxAttemptsAllowed = targetLesson.quiz?.maxAttemptsAllowed ?? 3;

        // Check prior submission count & enforce maxAttemptsAllowed
        const existingAttempts = await QuizSubmission.find({
            studentId,
            courseId,
            lessonId
        })
            .sort({ attemptNumber: -1 })
            .lean();

        const hasAlreadyPassed = existingAttempts.some((sub) => sub.passed);
        if (!isOwnerOrAdmin && !hasAlreadyPassed && existingAttempts.length >= maxAttemptsAllowed) {
            return sendError(
                res,
                403,
                `Maximum quiz attempts (${maxAttemptsAllowed}) reached for this assessment`
            );
        }

        // Validate submitted answer map against all quiz questions
        const answerMap = new Map();
        for (const item of answers) {
            if (item && typeof item.questionId === 'string') {
                answerMap.set(item.questionId, Number(item.selectedOptionIndex));
            }
        }

        const gradedAnswers = [];
        const review = [];
        let correctCount = 0;

        for (let i = 0; i < questions.length; i += 1) {
            const q = questions[i];
            const selectedIdx = answerMap.get(q.questionId);

            if (
                selectedIdx === undefined ||
                !Number.isInteger(selectedIdx) ||
                selectedIdx < 0 ||
                selectedIdx >= (q.options || []).length
            ) {
                return sendError(
                    res,
                    400,
                    `Please select a valid option for question ${i + 1}`
                );
            }

            const isCorrect = selectedIdx === Number(q.correctOptionIndex);
            if (isCorrect) correctCount += 1;

            gradedAnswers.push({
                questionId: q.questionId,
                selectedOptionIndex: selectedIdx,
                isCorrect
            });

            // Never expose correctOptionIndex on wrong answers; show explanation guidance only
            review.push({
                questionId: q.questionId,
                questionText: q.questionText,
                selectedOptionIndex: selectedIdx,
                selectedOptionText: q.options[selectedIdx] || '',
                isCorrect,
                explanation: !isCorrect
                    ? q.explanation || 'Review the previous lessons and try again.'
                    : ''
            });
        }

        const totalQuestions = questions.length;
        const scorePercentage = Math.round((correctCount / totalQuestions) * 100);
        const passed = scorePercentage >= passingScorePercentage;
        const attemptNumber = (existingAttempts[0]?.attemptNumber || 0) + 1;

        const submission = await QuizSubmission.create({
            studentId,
            courseId,
            lessonId,
            answers: gradedAnswers,
            scorePercentage,
            correctCount,
            totalQuestions,
            passed,
            attemptNumber,
            submittedAt: new Date()
        });

        let progressResult = null;
        if (passed) {
            progressResult = await completeLesson({
                user: req.user,
                courseId,
                lessonId,
                quizPassedVerified: true
            });
        }

        const attemptsUsed = attemptNumber;
        const attemptsRemaining = Math.max(0, maxAttemptsAllowed - attemptsUsed);

        await dispatchNotification({
            recipientId: studentId,
            courseId,
            type: 'quiz_result',
            title: passed
                ? `Passed Quiz: ${targetLesson.title} (${scorePercentage}%)`
                : `Quiz Graded: ${targetLesson.title} (${scorePercentage}%)`,
            message: passed
                ? `Great score! ${correctCount}/${totalQuestions} correct — next module unlocked.`
                : `Scored ${scorePercentage}% (${passingScorePercentage}% required). Review explanations and retry.`,
            link: `/learn/${courseId}?lesson=${encodeURIComponent(lessonId)}`
        });

        return sendSuccess(
            res,
            200,
            passed
                ? `Quiz passed with ${scorePercentage}%! Next lesson unlocked.`
                : `Scored ${scorePercentage}% (${passingScorePercentage}% required to pass).`,
            {
                submission: {
                    attemptNumber: submission.attemptNumber,
                    scorePercentage,
                    correctCount,
                    totalQuestions,
                    passingScorePercentage,
                    passed,
                    submittedAt: submission.submittedAt
                },
                attemptsUsed,
                maxAttemptsAllowed,
                attemptsRemaining,
                review,
                progress: progressResult?.progress || null,
                nextLessonId: progressResult?.nextLessonId || null
            }
        );
    } catch (error) {
        if (error.statusCode) {
            return sendError(res, error.statusCode, error.message);
        }
        return sendError(res, 500, 'Failed to evaluate quiz submission', error);
    }
};

/**
 * Retrieve attempt history & pass state for a specific quiz lesson.
 * GET /api/quizzes/:courseId/lessons/:lessonId/status
 */
const getQuizStatus = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const studentId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(courseId)
            .select('chapters')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        let targetLesson = null;
        for (const ch of course.chapters || []) {
            const found = (ch.lessons || []).find((l) => l.lessonId === lessonId);
            if (found) {
                targetLesson = found;
                break;
            }
        }

        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this course');
        }

        const passingScorePercentage = targetLesson.quiz?.passingScorePercentage ?? 80;
        const maxAttemptsAllowed = targetLesson.quiz?.maxAttemptsAllowed ?? 3;
        const questions = targetLesson.quiz?.questions || [];

        const submissions = await QuizSubmission.find({
            studentId,
            courseId,
            lessonId
        })
            .sort({ attemptNumber: -1 })
            .lean();

        const attemptsUsed = submissions.length;
        const hasPassed = submissions.some((s) => s.passed);
        const bestScore = submissions.reduce(
            (max, s) => Math.max(max, s.scorePercentage || 0),
            0
        );

        const latest = submissions[0] || null;
        const questionMap = new Map(questions.map((q) => [q.questionId, q]));
        const latestReview = latest
            ? (latest.answers || []).map((ans) => {
                  const q = questionMap.get(ans.questionId);
                  return {
                      questionId: ans.questionId,
                      questionText: q?.questionText || 'Question',
                      selectedOptionIndex: ans.selectedOptionIndex,
                      selectedOptionText: q?.options?.[ans.selectedOptionIndex] || '',
                      isCorrect: ans.isCorrect,
                      explanation: !ans.isCorrect
                          ? q?.explanation || 'Review the previous lessons and try again.'
                          : ''
                  };
              })
            : [];

        return sendSuccess(res, 200, 'Quiz status retrieved', {
            passingScorePercentage,
            maxAttemptsAllowed,
            attemptsUsed,
            attemptsRemaining: Math.max(0, maxAttemptsAllowed - attemptsUsed),
            hasPassed,
            bestScore,
            latestAttempt: latest
                ? {
                      attemptNumber: latest.attemptNumber,
                      scorePercentage: latest.scorePercentage,
                      correctCount: latest.correctCount,
                      totalQuestions: latest.totalQuestions,
                      passed: latest.passed,
                      submittedAt: latest.submittedAt
                  }
                : null,
            latestReview
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch quiz status', error);
    }
};

module.exports = {
    submitQuizAttempt,
    getQuizStatus
};
