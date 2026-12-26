const express = require('express');
const {
    getInstructorCourseAnalytics,
    sendAtRiskNudge
} = require('../controllers/analyticsController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

// Instructor Analytics Aggregation & ML Nudge Endpoints
router.get(
    '/instructor/courses',
    protect,
    restrictTo('instructor', 'admin'),
    getInstructorCourseAnalytics
);
router.post(
    '/instructor/nudge',
    protect,
    restrictTo('instructor', 'admin'),
    sendAtRiskNudge
);

module.exports = router;
