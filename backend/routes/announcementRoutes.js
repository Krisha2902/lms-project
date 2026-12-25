const express = require('express');
const { protect, restrictTo } = require('../middleware/auth');
const {
    broadcastAnnouncement,
    getCourseAnnouncements
} = require('../controllers/announcementController');

const router = express.Router();

router.use(protect);

router.get('/:courseId', getCourseAnnouncements);
router.post('/:courseId', restrictTo('instructor', 'admin'), broadcastAnnouncement);

module.exports = router;
