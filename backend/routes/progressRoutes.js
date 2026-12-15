const express = require('express');
const { protect } = require('../middleware/auth');
const {
    markLessonComplete,
    fetchCourseProgress,
    updateCurrentLesson
} = require('../controllers/progressController');

const router = express.Router();

// Linear Progression State Machine & Auto-Resume Sync endpoints (Protected)
router.post('/complete-lesson', protect, markLessonComplete);
router.patch('/current-lesson', protect, updateCurrentLesson);
router.get('/:courseId', protect, fetchCourseProgress);

module.exports = router;
