const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Course ID is required']
        },
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Student ID is required']
        },
        rating: {
            type: Number,
            required: [true, 'Rating between 1 and 5 is required'],
            min: [1, 'Minimum rating is 1 star'],
            max: [5, 'Maximum rating is 5 stars']
        },
        headline: {
            type: String,
            required: [true, 'Review headline is required'],
            trim: true,
            maxlength: [120, 'Headline cannot exceed 120 characters']
        },
        reviewText: {
            type: String,
            required: [true, 'Review feedback is required'],
            trim: true,
            maxlength: [1500, 'Review cannot exceed 1500 characters']
        },
        completionPercentageAtReview: {
            type: Number,
            default: 25,
            min: 0,
            max: 100
        },
        verifiedLearner: {
            type: Boolean,
            default: true
        },
        helpfulVotes: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User'
            }
        ]
    },
    {
        timestamps: true
    }
);

reviewSchema.index({ courseId: 1, studentId: 1 }, { unique: true });
reviewSchema.index({ courseId: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
