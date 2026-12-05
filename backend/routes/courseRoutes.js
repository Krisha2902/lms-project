const express = require('express');
const {
    getAllPublishedCourses,
    getCourseBySlug,
    createCourse,
    getInstructorCourses,
    getInstructorCourseById,
    toggleCoursePublish,
    getLessonContent
} = require('../controllers/courseController');
const { protect, restrictTo } = require('../middleware/auth');
const checkEnrollment = require('../middleware/checkEnrollment');

const router = express.Router();

// Protected Instructor/Admin routes (declared before /:slug to avoid route shadowing)
router.get('/instructor/my-courses', protect, restrictTo('instructor', 'admin'), getInstructorCourses);
router.get('/instructor/:id', protect, restrictTo('instructor', 'admin'), getInstructorCourseById);
router.post('/', protect, restrictTo('instructor', 'admin'), createCourse);
router.put('/:id/publish', protect, restrictTo('instructor', 'admin'), toggleCoursePublish);

// Secure Lesson Asset Delivery (Protected by checkEnrollment Access Gate)
router.get('/:courseId/lessons/:lessonId/content', checkEnrollment, getLessonContent);

// Public course browsing routes
router.get('/', getAllPublishedCourses);
router.get('/:slug', getCourseBySlug);

module.exports = router;
