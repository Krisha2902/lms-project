const mongoose = require('mongoose');

/**
 * Validate and normalize an instructor-authored quiz payload before saving into Lesson subdocuments.
 */
function normalizeAndValidateQuiz(rawQuiz, { requireQuestions = true } = {}) {
    if (rawQuiz === null || rawQuiz === undefined) {
        return requireQuestions
            ? { valid: false, message: 'Quiz configuration with at least 1 question is required' }
            : { valid: true, quiz: null };
    }

    if (typeof rawQuiz !== 'object' || Array.isArray(rawQuiz)) {
        return { valid: false, message: 'Quiz payload must be a valid object' };
    }

    const passingRaw =
        rawQuiz.passingScorePercentage === undefined || rawQuiz.passingScorePercentage === ''
            ? 80
            : Number(rawQuiz.passingScorePercentage);

    if (!Number.isFinite(passingRaw) || passingRaw < 1 || passingRaw > 100) {
        return {
            valid: false,
            message: 'Passing score percentage must be between 1 and 100'
        };
    }

    const maxAttemptsRaw =
        rawQuiz.maxAttemptsAllowed === undefined || rawQuiz.maxAttemptsAllowed === ''
            ? 3
            : Number(rawQuiz.maxAttemptsAllowed);

    if (!Number.isInteger(maxAttemptsRaw) || maxAttemptsRaw < 1 || maxAttemptsRaw > 20) {
        return {
            valid: false,
            message: 'Max attempts allowed must be an integer between 1 and 20'
        };
    }

    const rawQuestions = Array.isArray(rawQuiz.questions) ? rawQuiz.questions : [];
    if (requireQuestions && rawQuestions.length === 0) {
        return {
            valid: false,
            message: 'Quiz must contain at least 1 multiple-choice question'
        };
    }

    const normalizedQuestions = [];
    for (let i = 0; i < rawQuestions.length; i += 1) {
        const q = rawQuestions[i];
        const qNum = i + 1;

        if (!q || typeof q !== 'object') {
            return { valid: false, message: `Question ${qNum} is invalid` };
        }

        const questionText = typeof q.questionText === 'string' ? q.questionText.trim() : '';
        if (!questionText) {
            return { valid: false, message: `Question ${qNum} text is required` };
        }

        const options = Array.isArray(q.options)
            ? q.options.map((opt) => (typeof opt === 'string' ? opt.trim() : '')).filter(Boolean)
            : [];

        if (options.length < 2 || options.length > 6) {
            return {
                valid: false,
                message: `Question ${qNum} must have between 2 and 6 non-empty answer options`
            };
        }

        const correctIdx = Number(q.correctOptionIndex);
        if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx >= options.length) {
            return {
                valid: false,
                message: `Question ${qNum} has an invalid correct option index`
            };
        }

        normalizedQuestions.push({
            questionId:
                typeof q.questionId === 'string' && q.questionId.trim()
                    ? q.questionId.trim()
                    : new mongoose.Types.ObjectId().toString(),
            questionText,
            options,
            correctOptionIndex: correctIdx,
            explanation: typeof q.explanation === 'string' ? q.explanation.trim() : ''
        });
    }

    return {
        valid: true,
        quiz: {
            passingScorePercentage: Math.round(passingRaw),
            maxAttemptsAllowed: maxAttemptsRaw,
            questions: normalizedQuestions
        }
    };
}

/**
 * Strip answer keys (`correctOptionIndex` and `explanation`) for student/public consumption.
 */
function redactQuizAnswers(quiz) {
    if (!quiz || typeof quiz !== 'object') return null;

    return {
        passingScorePercentage: quiz.passingScorePercentage ?? 80,
        maxAttemptsAllowed: quiz.maxAttemptsAllowed ?? 3,
        questionCount: Array.isArray(quiz.questions) ? quiz.questions.length : 0,
        questions: (Array.isArray(quiz.questions) ? quiz.questions : []).map((q) => ({
            questionId: q.questionId,
            questionText: q.questionText,
            options: Array.isArray(q.options) ? [...q.options] : []
        }))
    };
}

module.exports = {
    normalizeAndValidateQuiz,
    redactQuizAnswers
};
