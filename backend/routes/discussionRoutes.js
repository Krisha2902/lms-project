const express = require('express');
const { protect } = require('../middleware/auth');
const {
    getLessonThreads,
    createLessonThread,
    addThreadReply,
    toggleThreadUpvote
} = require('../controllers/discussionController');

const router = express.Router();

router.use(protect);

router.get('/:courseId/lessons/:lessonId', getLessonThreads);
router.post('/:courseId/lessons/:lessonId', createLessonThread);
router.post('/:threadId/replies', addThreadReply);
router.post('/:threadId/upvote', toggleThreadUpvote);

module.exports = router;
