const express = require('express');
const { protect } = require('../middleware/auth');
const { submitQuizAttempt, getQuizStatus } = require('../controllers/quizController');

const router = express.Router();

// Student Interactive Quiz Evaluation & Status Routes (Protected)
router.get('/:courseId/lessons/:lessonId/status', protect, getQuizStatus);
router.post('/:courseId/lessons/:lessonId/submit', protect, submitQuizAttempt);

module.exports = router;
