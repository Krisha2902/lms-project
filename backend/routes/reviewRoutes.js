const express = require('express');
const {
    getCourseReviews,
    submitCourseReview,
    toggleReviewHelpful,
    deleteReview
} = require('../controllers/reviewController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/course/:courseId', getCourseReviews);
router.post('/course/:courseId', protect, submitCourseReview);
router.post('/:reviewId/helpful', protect, toggleReviewHelpful);
router.delete('/:reviewId', protect, deleteReview);

module.exports = router;
