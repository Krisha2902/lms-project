const express = require('express');
const {
    getAllPublishedCourses,
    getCourseSearchSuggestions,
    getCourseBySlug,
    createCourse,
    getInstructorCourses,
    getInstructorCourseById,
    toggleCoursePublish,
    getLessonContent,
    streamLessonAsset
} = require('../controllers/courseController');
const {
    addChapter,
    updateChapter,
    deleteChapter,
    addLesson,
    updateLesson,
    deleteLesson,
    syncCurriculumOrder,
    saveLessonQuiz
} = require('../controllers/curriculumController');
const { protect, restrictTo } = require('../middleware/auth');
const checkEnrollment = require('../middleware/checkEnrollment');

const router = express.Router();

// Protected Instructor/Admin routes (declared before /:slug to avoid route shadowing)
router.get('/instructor/my-courses', protect, restrictTo('instructor', 'admin'), getInstructorCourses);
router.get('/instructor/:id', protect, restrictTo('instructor', 'admin'), getInstructorCourseById);
router.post('/', protect, restrictTo('instructor', 'admin'), createCourse);
router.put('/:id/publish', protect, restrictTo('instructor', 'admin'), toggleCoursePublish);

// Day 8: Granular Atomic Nested Curriculum Mutation Routes
router.post('/:id/chapters', protect, restrictTo('instructor', 'admin'), addChapter);
router.put('/:id/chapters/:chapterId', protect, restrictTo('instructor', 'admin'), updateChapter);
router.delete('/:id/chapters/:chapterId', protect, restrictTo('instructor', 'admin'), deleteChapter);
router.post('/:id/chapters/:chapterId/lessons', protect, restrictTo('instructor', 'admin'), addLesson);
router.put('/:id/chapters/:chapterId/lessons/:lessonId', protect, restrictTo('instructor', 'admin'), updateLesson);
router.put('/:id/chapters/:chapterId/lessons/:lessonId/quiz', protect, restrictTo('instructor', 'admin'), saveLessonQuiz);
router.delete('/:id/chapters/:chapterId/lessons/:lessonId', protect, restrictTo('instructor', 'admin'), deleteLesson);
router.put('/:id/curriculum/reorder', protect, restrictTo('instructor', 'admin'), syncCurriculumOrder);

// Secure Lesson Asset Delivery (Protected by checkEnrollment Access Gate & Signed Stream Tokens)
router.get('/:courseId/lessons/:lessonId/content', checkEnrollment, getLessonContent);
router.get('/:courseId/lessons/:lessonId/stream', streamLessonAsset);

// Public course browsing & instant search routes
router.get('/suggestions', getCourseSearchSuggestions);
router.get('/', getAllPublishedCourses);
router.get('/:slug', getCourseBySlug);

module.exports = router;
