const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Review = require('../models/Review');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const CacheService = require('../services/CacheService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

const MIN_REVIEW_COMPLETION_PCT = 25;

async function resolveCompletionPct(courseId, studentId, enrollment) {
    if (!enrollment) return 0;
    if (typeof enrollment?.progress?.percentage === 'number') {
        return enrollment.progress.percentage;
    }
    try {
        if (mongoose.connection.readyState === 1 || Progress.findOne !== mongoose.Model.findOne) {
            const prog = await Progress.findOne({ courseId, studentId })
                .select('percentage isCompleted')
                .lean();
            if (typeof prog?.percentage === 'number') return prog.percentage;
            if (prog?.isCompleted) return 100;
        }
    } catch {
        // fallback cleanly when Progress mock is absent in offline unit tests
    }
    return enrollment.status === 'completed' ? 100 : 0;
}

// Compute weighted average rating (prioritizing higher-completion verified learners slightly)
function computeRatingMetrics(reviews = []) {
    const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (!reviews.length) {
        return { averageRating: 0, ratingsCount: 0, ratingDistribution: distribution };
    }

    let weightedSum = 0;
    let totalWeight = 0;

    for (const r of reviews) {
        const star = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
        distribution[star] = (distribution[star] || 0) + 1;
        const pct = Number(r.completionPercentageAtReview || 25);
        const weight = r.verifiedLearner ? 1 + Math.min(0.5, pct / 200) : 0.85;
        weightedSum += star * weight;
        totalWeight += weight;
    }

    const averageRating = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : 0;
    return {
        averageRating,
        ratingsCount: reviews.length,
        ratingDistribution: distribution
    };
}

async function recalculateCourseRating(courseId) {
    const reviews = await Review.find({ courseId })
        .select('rating completionPercentageAtReview verifiedLearner')
        .lean();
    const metrics = computeRatingMetrics(reviews);
    await Course.findByIdAndUpdate(courseId, {
        $set: {
            averageRating: metrics.averageRating,
            ratingsCount: metrics.ratingsCount
        }
    });
    await CacheService.invalidateCourseCatalogCache();
    return metrics;
}

function tryExtractUserId(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret');
        return decoded?.id || decoded?._id || null;
    } catch {
        return null;
    }
}

// GET /api/reviews/course/:courseId
const getCourseReviews = async (req, res) => {
    try {
        const { courseId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const reviews = await Review.find({ courseId })
            .populate('studentId', 'name avatar')
            .sort({ createdAt: -1 })
            .lean();

        const metrics = computeRatingMetrics(reviews);

        // Optional eligibility inspection for authenticated students
        let eligibility = {
            canReview: false,
            reason: 'Sign in and complete at least 25% of this course to leave a review.',
            completionPercentage: 0,
            minRequiredPercentage: MIN_REVIEW_COMPLETION_PCT,
            hasExistingReview: false
        };

        const callerUserId = req.user?._id?.toString() || tryExtractUserId(req);
        if (callerUserId && mongoose.Types.ObjectId.isValid(callerUserId)) {
            const enrollment = await Enrollment.findOne({
                courseId,
                studentId: callerUserId,
                status: { $ne: 'dropped' }
            })
                .select('progress status')
                .lean();

            const pct = await resolveCompletionPct(courseId, callerUserId, enrollment);
            const existing = reviews.some(
                (r) =>
                    (r.studentId?._id?.toString() || r.studentId?.toString()) ===
                    callerUserId.toString()
            );

            if (!enrollment) {
                eligibility = {
                    canReview: false,
                    reason: 'Enroll in this course and complete 25% to share a verified review.',
                    completionPercentage: 0,
                    minRequiredPercentage: MIN_REVIEW_COMPLETION_PCT,
                    hasExistingReview: false
                };
            } else if (pct < MIN_REVIEW_COMPLETION_PCT) {
                eligibility = {
                    canReview: false,
                    reason: `Complete at least ${MIN_REVIEW_COMPLETION_PCT}% of this course to review (${pct}% completed so far).`,
                    completionPercentage: pct,
                    minRequiredPercentage: MIN_REVIEW_COMPLETION_PCT,
                    hasExistingReview: existing
                };
            } else {
                eligibility = {
                    canReview: true,
                    reason: existing ? 'Update your verified learner review.' : 'Eligible to post a verified review!',
                    completionPercentage: pct,
                    minRequiredPercentage: MIN_REVIEW_COMPLETION_PCT,
                    hasExistingReview: existing
                };
            }
        }

        return sendSuccess(res, 200, 'Course reviews retrieved successfully', {
            ...metrics,
            reviews,
            eligibility
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to retrieve course reviews', error);
    }
};

// POST /api/reviews/course/:courseId (Protected, requires Enrollment >= 25% completion)
const submitCourseReview = async (req, res) => {
    try {
        const { courseId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(courseId).select('_id title isPublished').lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        const enrollment = await Enrollment.findOne({
            courseId,
            studentId: req.user._id,
            status: { $ne: 'dropped' }
        })
            .select('progress status')
            .lean();

        if (!enrollment) {
            return sendError(
                res,
                403,
                'Access Denied: You must be enrolled in this course to submit a review'
            );
        }

        const completionPct = await resolveCompletionPct(courseId, req.user._id, enrollment);
        if (completionPct < MIN_REVIEW_COMPLETION_PCT) {
            return sendError(
                res,
                403,
                `Complete at least ${MIN_REVIEW_COMPLETION_PCT}% of the course before submitting a review (current progress: ${completionPct}%)`
            );
        }

        const ratingNum = Number(req.body?.rating);
        if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
            return sendError(res, 400, 'Rating must be an integer between 1 and 5');
        }

        const cleanHeadline = typeof req.body?.headline === 'string' ? req.body.headline.trim() : '';
        const cleanText = typeof req.body?.reviewText === 'string' ? req.body.reviewText.trim() : '';

        if (!cleanHeadline || cleanHeadline.length < 3) {
            return sendError(res, 400, 'Review headline must be at least 3 characters long');
        }
        if (!cleanText || cleanText.length < 10) {
            return sendError(res, 400, 'Review feedback must be at least 10 characters long');
        }

        const existing = await Review.findOne({ courseId, studentId: req.user._id });
        let reviewDoc;
        let isNew = false;

        if (existing) {
            existing.rating = ratingNum;
            existing.headline = cleanHeadline;
            existing.reviewText = cleanText;
            existing.completionPercentageAtReview = completionPct;
            existing.verifiedLearner = true;
            reviewDoc = await existing.save();
        } else {
            isNew = true;
            reviewDoc = await Review.create({
                courseId,
                studentId: req.user._id,
                rating: ratingNum,
                headline: cleanHeadline,
                reviewText: cleanText,
                completionPercentageAtReview: completionPct,
                verifiedLearner: true
            });
        }

        const metrics = await recalculateCourseRating(courseId);
        const populated = await Review.findById(reviewDoc._id)
            .populate('studentId', 'name avatar')
            .lean();

        return sendSuccess(
            res,
            isNew ? 201 : 200,
            isNew ? 'Verified review submitted successfully' : 'Verified review updated successfully',
            {
                review: populated || reviewDoc,
                ...metrics
            }
        );
    } catch (error) {
        return sendError(res, 500, 'Failed to submit course review', error);
    }
};

// POST /api/reviews/:reviewId/helpful
const toggleReviewHelpful = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(reviewId)) {
            return sendError(res, 400, 'Invalid review ID format');
        }

        const review = await Review.findById(reviewId);
        if (!review) {
            return sendError(res, 404, 'Review not found');
        }

        const userIdStr = req.user._id.toString();
        const exists = (review.helpfulVotes || []).some((id) => id.toString() === userIdStr);
        if (exists) {
            review.helpfulVotes = review.helpfulVotes.filter((id) => id.toString() !== userIdStr);
        } else {
            review.helpfulVotes.push(req.user._id);
        }
        await review.save();

        return sendSuccess(res, 200, 'Helpful vote updated', {
            helpfulCount: review.helpfulVotes.length,
            hasVoted: !exists
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to update helpful vote', error);
    }
};

// DELETE /api/reviews/:reviewId
const deleteReview = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(reviewId)) {
            return sendError(res, 400, 'Invalid review ID format');
        }

        const review = await Review.findById(reviewId);
        if (!review) {
            return sendError(res, 404, 'Review not found');
        }

        if (
            req.user.role !== 'admin' &&
            review.studentId.toString() !== req.user._id.toString()
        ) {
            return sendError(res, 403, 'Access Denied: You can only delete your own review');
        }

        const courseId = review.courseId;
        await review.deleteOne();
        const metrics = await recalculateCourseRating(courseId);

        return sendSuccess(res, 200, 'Review deleted successfully', metrics);
    } catch (error) {
        return sendError(res, 500, 'Failed to delete review', error);
    }
};

module.exports = {
    computeRatingMetrics,
    getCourseReviews,
    submitCourseReview,
    toggleReviewHelpful,
    deleteReview
};
