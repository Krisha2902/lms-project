const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const { sendError } = require('../utils/apiResponse');

// Middleware to gate access to course lessons based on JWT enrollment status or free preview
const checkEnrollment = async (req, res, next) => {
    try {
        const { courseId, lessonId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(courseId)) {
            return sendError(res, 400, 'Invalid course ID format');
        }

        // Fetch course structure to check free preview status
        const course = await Course.findById(courseId).select('chapters isPublished instructorId').lean();
        if (!course) {
            return sendError(res, 404, 'Course not found');
        }

        // Check if the requested lesson is marked as a Free Preview
        let isFree = false;
        if (lessonId && course.chapters) {
            for (const chapter of course.chapters) {
                const lesson = chapter.lessons.find((l) => l.lessonId === lessonId);
                if (lesson && lesson.isFreePreview) {
                    isFree = true;
                    break;
                }
            }
        }

        if (isFree) {
            req.isFreePreview = true;
            return next();
        }

        // Require valid JWT token for locked lessons
        let token;
        if (
            req.headers.authorization &&
            req.headers.authorization.startsWith('Bearer')
        ) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token) {
            return sendError(
                res,
                401,
                'Authentication required to access locked lessons'
            );
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return sendError(res, 401, 'Invalid or expired token');
        }

        const currentUser = await User.findById(decoded.id).select('_id role isActive').lean();
        if (!currentUser || !currentUser.isActive) {
            return sendError(res, 401, 'User belonging to this token is inactive or no longer exists');
        }

        req.user = currentUser;

        // Allow course instructor or admin to preview their own course content
        if (
            currentUser.role === 'admin' ||
            (course.instructorId && course.instructorId.toString() === currentUser._id.toString())
        ) {
            return next();
        }

        // Query active enrollment using compound index { studentId: 1, courseId: 1 }
        const enrollment = await Enrollment.findOne({
            studentId: currentUser._id,
            courseId,
            status: { $in: ['active', 'completed'] }
        }).lean();

        if (!enrollment) {
            return sendError(
                res,
                403,
                'Access Denied: You must be enrolled in this course to access this lesson'
            );
        }

        req.enrollment = enrollment;
        next();
    } catch (error) {
        return sendError(res, 500, 'Error verifying course enrollment', error);
    }
};

module.exports = checkEnrollment;
