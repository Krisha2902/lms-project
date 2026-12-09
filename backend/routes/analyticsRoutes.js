const express = require('express');
const { getInstructorCourseAnalytics } = require('../controllers/analyticsController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

// Instructor Analytics Aggregation Endpoint
router.get(
    '/instructor/courses',
    protect,
    restrictTo('instructor', 'admin'),
    getInstructorCourseAnalytics
);

module.exports = router;
