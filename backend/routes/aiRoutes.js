const express = require('express');
const { protect, restrictTo } = require('../middleware/auth');
const { askAiLessonTutor, generateInstructorQuiz } = require('../controllers/aiController');

const router = express.Router();

router.use(protect);

router.post('/tutor/:courseId/lessons/:lessonId', askAiLessonTutor);
router.post('/generate-quiz', restrictTo('instructor', 'admin'), generateInstructorQuiz);

module.exports = router;
