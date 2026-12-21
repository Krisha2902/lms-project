const mongoose = require('mongoose');

const submittedAnswerSchema = new mongoose.Schema(
    {
        questionId: {
            type: String,
            required: [true, 'Question ID is required'],
            trim: true
        },
        selectedOptionIndex: {
            type: Number,
            required: [true, 'Selected option index is required'],
            min: 0
        },
        isCorrect: {
            type: Boolean,
            required: true
        }
    },
    { _id: false }
);

const quizSubmissionSchema = new mongoose.Schema(
    {
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Student ID is required'],
            index: true
        },
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Course ID is required'],
            index: true
        },
        lessonId: {
            type: String,
            required: [true, 'Lesson ID is required'],
            trim: true
        },
        answers: {
            type: [submittedAnswerSchema],
            default: []
        },
        scorePercentage: {
            type: Number,
            min: 0,
            max: 100,
            required: true
        },
        correctCount: {
            type: Number,
            min: 0,
            required: true
        },
        totalQuestions: {
            type: Number,
            min: 1,
            required: true
        },
        passed: {
            type: Boolean,
            required: true
        },
        attemptNumber: {
            type: Number,
            min: 1,
            required: true
        },
        submittedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

// Compound unique index enforces attempt sequence integrity per student, course, and quiz lesson
quizSubmissionSchema.index(
    { studentId: 1, courseId: 1, lessonId: 1, attemptNumber: 1 },
    { unique: true }
);

// Fast lookup index for student quiz attempt history
quizSubmissionSchema.index({ studentId: 1, courseId: 1, lessonId: 1 });

const QuizSubmission = mongoose.model('QuizSubmission', quizSubmissionSchema);

module.exports = QuizSubmission;
