const express = require('express');
const { protect } = require('../middleware/auth');
const {
    getCourseNotes,
    createLessonNote,
    updateNote,
    deleteNote,
    exportCourseNotes
} = require('../controllers/noteController');

const router = express.Router();

router.use(protect);

router.get('/:courseId/export', exportCourseNotes);
router.get('/:courseId', getCourseNotes);
router.post('/:courseId/lessons/:lessonId', createLessonNote);
router.put('/:noteId', updateNote);
router.delete('/:noteId', deleteNote);

module.exports = router;
