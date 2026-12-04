const express = require('express');
const {
    getAllPublishedCourses,
    getCourseBySlug,
    createCourse,
    getInstructorCourses,
    getLessonContent
} = require('../controllers/courseController');
const { protect, restrictTo } = require('../middleware/auth');
const checkEnrollment = require('../middleware/checkEnrollment');

const router = express.Router();

// Protected Instructor/Admin routes (declared before /:slug to avoid route shadowing)
router.get('/instructor/my-courses', protect, restrictTo('instructor', 'admin'), getInstructorCourses);
router.post('/', protect, restrictTo('instructor', 'admin'), createCourse);

// Secure Lesson Asset Delivery (Protected by checkEnrollment Access Gate)
router.get('/:courseId/lessons/:lessonId/content', checkEnrollment, getLessonContent);

// Public course browsing routes
router.get('/', getAllPublishedCourses);
router.get('/:slug', getCourseBySlug);

module.exports = router;
