const express = require('express');
const { protect } = require('../middleware/auth');
const { markLessonComplete, fetchCourseProgress } = require('../controllers/progressController');

const router = express.Router();

// Linear Progression State Machine endpoints (Protected)
router.post('/complete-lesson', protect, markLessonComplete);
router.get('/:courseId', protect, fetchCourseProgress);

module.exports = router;
