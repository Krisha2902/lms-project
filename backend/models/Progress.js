const mongoose = require('mongoose');

const completedLessonSubSchema = new mongoose.Schema(
    {
        lessonId: {
            type: String,
            required: [true, 'Lesson ID is required'],
            trim: true
        },
        completedAt: {
            type: Date,
            default: Date.now
        }
    },
    { _id: false }
);

const progressSchema = new mongoose.Schema(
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
        completedLessons: {
            type: [completedLessonSubSchema],
            default: []
        },
        currentLessonId: {
            type: String,
            default: null
        },
        percentage: {
            type: Number,
            min: 0,
            max: 100,
            default: 0
        },
        isCompleted: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

// Compound unique index prevents duplicate progress records per student & course
progressSchema.index({ studentId: 1, courseId: 1 }, { unique: true });

const Progress = mongoose.model('Progress', progressSchema);

module.exports = Progress;
