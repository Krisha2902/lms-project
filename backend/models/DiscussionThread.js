const mongoose = require('mongoose');

const threadReplySchema = new mongoose.Schema(
    {
        replyId: {
            type: String,
            default: () => new mongoose.Types.ObjectId().toString()
        },
        authorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        authorName: {
            type: String,
            required: true,
            trim: true
        },
        authorRole: {
            type: String,
            enum: ['student', 'instructor', 'admin'],
            default: 'student'
        },
        content: {
            type: String,
            required: [true, 'Reply content is required'],
            trim: true,
            maxlength: 2000
        },
        isVerifiedAnswer: {
            type: Boolean,
            default: false
        },
        createdAt: {
            type: Date,
            default: Date.now
        }
    },
    { _id: false }
);

const discussionThreadSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Course ID is required'],
            index: true
        },
        lessonId: {
            type: String,
            required: [true, 'Lesson ID is required'],
            trim: true,
            index: true
        },
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Author ID is required'],
            index: true
        },
        authorName: {
            type: String,
            required: true,
            trim: true
        },
        authorRole: {
            type: String,
            enum: ['student', 'instructor', 'admin'],
            default: 'student'
        },
        title: {
            type: String,
            required: [true, 'Question title is required'],
            trim: true,
            maxlength: 180
        },
        content: {
            type: String,
            required: [true, 'Question details are required'],
            trim: true,
            maxlength: 3000
        },
        videoTimestamp: {
            type: Number,
            min: 0,
            default: null
        },
        upvotes: {
            type: [mongoose.Schema.Types.ObjectId],
            default: []
        },
        replies: {
            type: [threadReplySchema],
            default: []
        },
        hasVerifiedAnswer: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

// Fast lookup index for lesson-scoped Q&A threads sorted by newest/upvoted
discussionThreadSchema.index({ courseId: 1, lessonId: 1, createdAt: -1 });

const DiscussionThread = mongoose.model('DiscussionThread', discussionThreadSchema);

module.exports = DiscussionThread;
