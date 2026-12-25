const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const DiscussionThread = require('../models/DiscussionThread');
const { emitToCourse, dispatchNotification } = require('../services/RealtimeService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

async function verifyLessonAccess(courseId, lessonId, user) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return { error: { status: 400, message: 'Invalid course ID format' } };
    }

    const course = await Course.findById(courseId)
        .select('title instructorId chapters')
        .lean();

    if (!course) {
        return { error: { status: 404, message: 'Course not found' } };
    }

    let targetLesson = null;
    for (const ch of course.chapters || []) {
        const found = (ch.lessons || []).find((l) => l.lessonId === lessonId);
        if (found) {
            targetLesson = found;
            break;
        }
    }

    if (!targetLesson) {
        return { error: { status: 404, message: 'Lesson not found in this course' } };
    }

    const isOwnerOrAdmin =
        user.role === 'admin' ||
        (course.instructorId && course.instructorId.toString() === user._id.toString());

    if (!isOwnerOrAdmin && !targetLesson.isFreePreview) {
        const enrollment = await Enrollment.findOne({
            studentId: user._id,
            courseId,
            status: { $in: ['active', 'completed'] }
        }).lean();

        if (!enrollment) {
            return {
                error: {
                    status: 403,
                    message: 'Access Denied: Enroll in this course to participate in lesson Q&A'
                }
            };
        }
    }

    return { course, lesson: targetLesson, isOwnerOrAdmin };
}

function serializeThread(thread, userId) {
    const upvoteIds = (thread.upvotes || []).map((id) => id.toString());
    return {
        ...thread,
        upvoteCount: upvoteIds.length,
        hasUpvoted: upvoteIds.includes(userId.toString())
    };
}

/**
 * GET /api/discussions/:courseId/lessons/:lessonId
 */
const getLessonThreads = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { sort } = req.query;

        const access = await verifyLessonAccess(courseId, lessonId, req.user);
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        const threads = await DiscussionThread.find({ courseId, lessonId })
            .sort({ createdAt: -1 })
            .lean();

        const serialized = threads.map((t) => serializeThread(t, req.user._id));
        if (sort === 'top') {
            serialized.sort(
                (a, b) =>
                    Number(b.hasVerifiedAnswer) - Number(a.hasVerifiedAnswer) ||
                    b.upvoteCount - a.upvoteCount
            );
        }

        return sendSuccess(res, 200, 'Lesson Q&A threads retrieved', {
            count: serialized.length,
            threads: serialized
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to load lesson Q&A threads', error);
    }
};

/**
 * POST /api/discussions/:courseId/lessons/:lessonId
 */
const createLessonThread = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { title, content, videoTimestamp } = req.body || {};

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        const cleanContent = typeof content === 'string' ? content.trim() : '';

        if (!cleanTitle || !cleanContent) {
            return sendError(res, 400, 'Both question title and details are required');
        }

        const access = await verifyLessonAccess(courseId, lessonId, req.user);
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        let parsedTimestamp = null;
        if (videoTimestamp !== undefined && videoTimestamp !== null && videoTimestamp !== '') {
            const num = Number(videoTimestamp);
            if (!Number.isFinite(num) || num < 0) {
                return sendError(res, 400, 'Video timestamp must be a non-negative number of seconds');
            }
            parsedTimestamp = Math.floor(num);
        }

        const created = await DiscussionThread.create({
            courseId,
            lessonId,
            studentId: req.user._id,
            authorName: req.user.name || 'Student',
            authorRole: req.user.role || 'student',
            title: cleanTitle,
            content: cleanContent,
            videoTimestamp: parsedTimestamp,
            upvotes: [],
            replies: [],
            hasVerifiedAnswer: false
        });

        const plain = typeof created.toObject === 'function' ? created.toObject() : created;
        const threadPayload = serializeThread(plain, req.user._id);

        emitToCourse(courseId, 'qa:update', {
            action: 'thread_created',
            courseId,
            lessonId,
            thread: threadPayload
        });

        return sendSuccess(res, 201, 'Question posted to lesson Q&A', {
            thread: threadPayload
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to create Q&A thread', error);
    }
};

/**
 * POST /api/discussions/:threadId/replies
 */
const addThreadReply = async (req, res) => {
    try {
        const { threadId } = req.params;
        const { content } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(threadId)) {
            return sendError(res, 400, 'Invalid thread ID format');
        }

        const cleanContent = typeof content === 'string' ? content.trim() : '';
        if (!cleanContent) {
            return sendError(res, 400, 'Reply content is required');
        }

        const thread = await DiscussionThread.findById(threadId).lean();
        if (!thread) {
            return sendError(res, 404, 'Discussion thread not found');
        }

        const access = await verifyLessonAccess(
            thread.courseId.toString(),
            thread.lessonId,
            req.user
        );
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        const isInstructorVerified =
            access.isOwnerOrAdmin || req.user.role === 'instructor' || req.user.role === 'admin';

        const newReply = {
            replyId: new mongoose.Types.ObjectId().toString(),
            authorId: req.user._id,
            authorName: req.user.name || 'Learner',
            authorRole: req.user.role || 'student',
            content: cleanContent,
            isVerifiedAnswer: isInstructorVerified,
            createdAt: new Date()
        };

        const updated = await DiscussionThread.findByIdAndUpdate(
            threadId,
            {
                $push: { replies: newReply },
                ...(isInstructorVerified ? { $set: { hasVerifiedAnswer: true } } : {})
            },
            { new: true }
        ).lean();

        const serialized = serializeThread(updated, req.user._id);

        emitToCourse(thread.courseId.toString(), 'qa:update', {
            action: 'reply_added',
            courseId: thread.courseId.toString(),
            lessonId: thread.lessonId,
            thread: serialized
        });

        if (thread.studentId.toString() !== req.user._id.toString()) {
            await dispatchNotification({
                recipientId: thread.studentId,
                courseId: thread.courseId,
                type: 'qa_reply',
                title: isInstructorVerified
                    ? `Instructor replied to: "${thread.title}"`
                    : `New reply on: "${thread.title}"`,
                message: cleanContent.slice(0, 140),
                link: `/learn/${thread.courseId}?lesson=${encodeURIComponent(thread.lessonId)}`
            });
        }

        return sendSuccess(res, 201, 'Reply added successfully', {
            reply: newReply,
            thread: serialized
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to post reply', error);
    }
};

/**
 * POST /api/discussions/:threadId/upvote
 */
const toggleThreadUpvote = async (req, res) => {
    try {
        const { threadId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(threadId)) {
            return sendError(res, 400, 'Invalid thread ID format');
        }

        const thread = await DiscussionThread.findById(threadId).lean();
        if (!thread) {
            return sendError(res, 404, 'Discussion thread not found');
        }

        const alreadyUpvoted = (thread.upvotes || []).some(
            (id) => id.toString() === req.user._id.toString()
        );

        const updateOp = alreadyUpvoted
            ? { $pull: { upvotes: req.user._id } }
            : { $addToSet: { upvotes: req.user._id } };

        const updated = await DiscussionThread.findByIdAndUpdate(threadId, updateOp, {
            new: true
        }).lean();

        const serialized = serializeThread(updated, req.user._id);

        emitToCourse(thread.courseId.toString(), 'qa:update', {
            action: 'upvote_toggled',
            courseId: thread.courseId.toString(),
            lessonId: thread.lessonId,
            thread: serialized
        });

        return sendSuccess(res, 200, alreadyUpvoted ? 'Upvote removed' : 'Question upvoted', {
            thread: serialized
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to toggle upvote', error);
    }
};

module.exports = {
    getLessonThreads,
    createLessonThread,
    addThreadReply,
    toggleThreadUpvote
};
