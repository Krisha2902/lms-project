const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const { emitToUser, emitToCourse } = require('../services/RealtimeService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

/**
 * POST /api/announcements/:courseId
 * Instructor broadcasts an announcement to all enrolled students and pushes live notifications.
 */
const broadcastAnnouncement = async (req, res) => {
    try {
        const { courseId } = req.params;
        const { title, message, priority } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        const cleanMessage = typeof message === 'string' ? message.trim() : '';
        if (!cleanTitle || !cleanMessage) {
            return sendError(res, 400, 'Announcement title and message are required');
        }

        const safePriority = ['info', 'important', 'update'].includes(priority) ? priority : 'info';

        const course = await Course.findById(courseId)
            .select('title instructorId')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        if (
            req.user.role !== 'admin' &&
            course.instructorId.toString() !== req.user._id.toString()
        ) {
            return sendError(
                res,
                403,
                'Access Denied: You can only post announcements for your own courses'
            );
        }

        const created = await Announcement.create({
            courseId,
            instructorId: req.user._id,
            instructorName: req.user.name || 'Course Instructor',
            title: cleanTitle,
            message: cleanMessage,
            priority: safePriority
        });

        const announcement = typeof created.toObject === 'function' ? created.toObject() : created;

        // Fan out persistent notifications + live toast events to all enrolled students
        const enrollments = await Enrollment.find({
            courseId,
            status: { $in: ['active', 'completed'] }
        })
            .select('studentId')
            .lean();

        let deliveredCount = 0;
        if (enrollments.length > 0) {
            const notifPayloads = enrollments.map((enr) => ({
                recipientId: enr.studentId,
                courseId,
                type: 'announcement',
                title: `${course.title}: ${cleanTitle}`,
                message: cleanMessage,
                link: `/learn/${courseId}`,
                isRead: false,
                createdAt: new Date()
            }));

            const inserted = await Notification.insertMany(notifPayloads);
            const docs = Array.isArray(inserted) ? inserted : notifPayloads;

            docs.forEach((notifDoc) => {
                const plain = typeof notifDoc.toObject === 'function' ? notifDoc.toObject() : notifDoc;
                emitToUser(plain.recipientId.toString(), 'notification:new', {
                    notification: plain
                });
            });
            deliveredCount = docs.length;
        }

        emitToCourse(courseId, 'announcement:new', {
            courseId,
            announcement
        });

        return sendSuccess(res, 201, 'Announcement broadcasted to enrolled learners', {
            announcement,
            notifiedStudentsCount: deliveredCount
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to broadcast announcement', error);
    }
};

/**
 * GET /api/announcements/:courseId
 */
const getCourseAnnouncements = async (req, res) => {
    try {
        const { courseId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        const course = await Course.findById(courseId)
            .select('title instructorId')
            .lean();

        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        const isOwnerOrAdmin =
            req.user.role === 'admin' ||
            (course.instructorId && course.instructorId.toString() === req.user._id.toString());

        if (!isOwnerOrAdmin) {
            const enrollment = await Enrollment.findOne({
                studentId: req.user._id,
                courseId,
                status: { $in: ['active', 'completed'] }
            }).lean();

            if (!enrollment) {
                return sendError(
                    res,
                    403,
                    'Access Denied: Enroll in this course to view announcements'
                );
            }
        }

        const announcements = await Announcement.find({ courseId })
            .sort({ createdAt: -1 })
            .lean();

        return sendSuccess(res, 200, 'Course announcements retrieved', {
            count: announcements.length,
            announcements
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch course announcements', error);
    }
};

/**
 * GET /api/notifications
 */
const getMyNotifications = async (req, res) => {
    try {
        const notifications = await Notification.find({ recipientId: req.user._id })
            .sort({ createdAt: -1 })
            .limit(25)
            .lean();

        const unreadCount = notifications.filter((n) => !n.isRead).length;

        return sendSuccess(res, 200, 'Notifications retrieved', {
            count: notifications.length,
            unreadCount,
            notifications
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch notifications', error);
    }
};

/**
 * PATCH /api/notifications/:notificationId/read
 */
const markNotificationRead = async (req, res) => {
    try {
        const { notificationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(notificationId)) {
            return sendError(res, 400, 'Invalid notification ID format');
        }

        const notif = await Notification.findById(notificationId).lean();
        if (!notif) {
            return sendError(res, 404, 'Notification not found');
        }

        if (notif.recipientId.toString() !== req.user._id.toString()) {
            return sendError(res, 403, 'Access Denied: Cannot modify another user notification');
        }

        const updated = await Notification.findByIdAndUpdate(
            notificationId,
            { $set: { isRead: true, readAt: new Date() } },
            { new: true }
        ).lean();

        return sendSuccess(res, 200, 'Notification marked as read', { notification: updated });
    } catch (error) {
        return sendError(res, 500, 'Failed to mark notification as read', error);
    }
};

/**
 * PATCH /api/notifications/read-all
 */
const markAllNotificationsRead = async (req, res) => {
    try {
        await Notification.updateMany(
            { recipientId: req.user._id, isRead: false },
            { $set: { isRead: true, readAt: new Date() } }
        );

        return sendSuccess(res, 200, 'All notifications marked as read', {
            unreadCount: 0
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to mark all notifications read', error);
    }
};

module.exports = {
    broadcastAnnouncement,
    getCourseAnnouncements,
    getMyNotifications,
    markNotificationRead,
    markAllNotificationsRead
};
