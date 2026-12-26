const mongoose = require('mongoose');

// Quiz Question Subdocument Schema (Embedded inside Quiz)
const quizQuestionSchema = new mongoose.Schema(
    {
        questionId: {
            type: String,
            default: () => new mongoose.Types.ObjectId().toString()
        },
        questionText: {
            type: String,
            required: [true, 'Question text is required'],
            trim: true
        },
        options: {
            type: [String],
            validate: {
                validator: (arr) => Array.isArray(arr) && arr.length >= 2 && arr.length <= 6,
                message: 'Each question must have between 2 and 6 answer options'
            }
        },
        correctOptionIndex: {
            type: Number,
            required: [true, 'Correct option index is required'],
            min: 0
        },
        explanation: {
            type: String,
            trim: true,
            default: ''
        }
    },
    { _id: false }
);

// Quiz Configuration Subdocument Schema (Embedded inside Lesson)
const quizSchema = new mongoose.Schema(
    {
        passingScorePercentage: {
            type: Number,
            min: 1,
            max: 100,
            default: 80
        },
        maxAttemptsAllowed: {
            type: Number,
            min: 1,
            max: 20,
            default: 3
        },
        questions: {
            type: [quizQuestionSchema],
            default: []
        }
    },
    { _id: false }
);

// Lesson Subdocument Schema
const lessonSchema = new mongoose.Schema(
    {
        lessonId: {
            type: String,
            default: () => new mongoose.Types.ObjectId().toString()
        },
        title: {
            type: String,
            required: [true, 'Lesson title is required'],
            trim: true
        },
        order: {
            type: Number,
            required: true,
            default: 1
        },
        contentType: {
            type: String,
            enum: ['video', 'article', 'quiz'],
            default: 'video'
        },
        videoUrl: {
            type: String,
            default: ''
        },
        textContent: {
            type: String,
            default: ''
        },
        quiz: {
            type: quizSchema,
            default: null
        },
        durationMinutes: {
            type: Number,
            default: 10
        },
        isFreePreview: {
            type: Boolean,
            default: false
        },
        codePlayground: {
            enabled: { type: Boolean, default: false },
            language: {
                type: String,
                enum: ['javascript', 'python'],
                default: 'javascript'
            },
            instructions: { type: String, default: '' },
            starterCode: { type: String, default: '' },
            testCases: [
                {
                    label: { type: String, trim: true },
                    callExpression: { type: String, trim: true },
                    expectedOutput: { type: String, trim: true }
                }
            ]
        }
    },
    { _id: false }
);

// Chapter Subdocument Schema
const chapterSchema = new mongoose.Schema(
    {
        chapterId: {
            type: String,
            default: () => new mongoose.Types.ObjectId().toString()
        },
        title: {
            type: String,
            required: [true, 'Chapter title is required'],
            trim: true
        },
        order: {
            type: Number,
            required: true,
            default: 1
        },
        summary: {
            type: String,
            default: ''
        },
        lessons: [lessonSchema]
    },
    { _id: false }
);

// Course Root Schema
const courseSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: [true, 'Course title is required'],
            trim: true,
            maxlength: [120, 'Course title cannot exceed 120 characters']
        },
        slug: {
            type: String,
            unique: true,
            lowercase: true
        },
        subtitle: {
            type: String,
            trim: true,
            default: ''
        },
        description: {
            type: String,
            required: [true, 'Course description is required']
        },
        instructorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'An instructor must be assigned to this course']
        },
        category: {
            type: String,
            required: [true, 'Category is required'],
            trim: true
        },
        level: {
            type: String,
            enum: ['Beginner', 'Intermediate', 'Advanced'],
            default: 'Beginner'
        },
        language: {
            type: String,
            trim: true,
            default: 'English'
        },
        tags: {
            type: [String],
            default: []
        },
        averageRating: {
            type: Number,
            default: 0,
            min: 0,
            max: 5
        },
        ratingsCount: {
            type: Number,
            default: 0,
            min: 0
        },
        price: {
            type: Number,
            default: 0,
            min: [0, 'Price cannot be negative']
        },
        thumbnailUrl: {
            type: String,
            default: ''
        },
        isPublished: {
            type: Boolean,
            default: false
        },
        chapters: [chapterSchema]
    },
    {
        timestamps: true
    }
);

// Fast Performance Compound & Full-Text Indexes (< 200ms API Latency SLA)
courseSchema.index({ slug: 1 });
courseSchema.index({ instructorId: 1 });
courseSchema.index({ isPublished: 1, category: 1 });
courseSchema.index(
    { title: 'text', description: 'text', subtitle: 'text', tags: 'text' },
    {
        weights: { title: 10, tags: 6, subtitle: 4, description: 2 },
        name: 'course_full_text_idx'
    }
);

// Helper to auto-generate unique slug from title
courseSchema.pre('save', function () {
    if (this.isModified('title') || !this.slug) {
        const baseSlug = this.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)+/g, '') || 'course';
        const randomSuffix = Math.random().toString(36).slice(2, 6);
        this.slug = `${baseSlug}-${randomSuffix}`;
    }
});

const Course = mongoose.model('Course', courseSchema);

module.exports = Course;
