const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const StudentNote = require('../models/StudentNote');
const { sendSuccess, sendError } = require('../utils/apiResponse');

function formatTimestamp(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function verifyCourseAccess(courseId, user, lessonId = null) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return { error: { status: 400, message: 'Invalid course ID format' } };
    }

    const course = await Course.findById(courseId)
        .select('title slug instructorId chapters')
        .lean();

    if (!course) {
        return { error: { status: 404, message: 'Course not found' } };
    }

    let matchedLesson = null;
    if (lessonId) {
        for (const ch of course.chapters || []) {
            const found = (ch.lessons || []).find((l) => l.lessonId === lessonId);
            if (found) {
                matchedLesson = found;
                break;
            }
        }
        if (!matchedLesson) {
            return { error: { status: 404, message: 'Lesson not found in this course' } };
        }
    }

    const isOwnerOrAdmin =
        user.role === 'admin' ||
        (course.instructorId && course.instructorId.toString() === user._id.toString());

    if (!isOwnerOrAdmin && !matchedLesson?.isFreePreview) {
        const enrollment = await Enrollment.findOne({
            studentId: user._id,
            courseId,
            status: { $in: ['active', 'completed'] }
        }).lean();

        if (!enrollment) {
            return {
                error: {
                    status: 403,
                    message: 'Access Denied: You must be enrolled in this course to manage notes'
                }
            };
        }
    }

    return { course, lesson: matchedLesson };
}

/**
 * GET /api/notes/:courseId?lessonId=...
 */
const getCourseNotes = async (req, res) => {
    try {
        const { courseId } = req.params;
        const { lessonId } = req.query;

        const access = await verifyCourseAccess(courseId, req.user, lessonId || null);
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        const filter = {
            studentId: req.user._id,
            courseId
        };
        if (lessonId) {
            filter.lessonId = lessonId;
        }

        const notes = await StudentNote.find(filter)
            .sort({ videoTimestamp: 1, createdAt: 1 })
            .lean();

        return sendSuccess(res, 200, 'Private notes retrieved successfully', {
            count: notes.length,
            notes
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch private notes', error);
    }
};

/**
 * POST /api/notes/:courseId/lessons/:lessonId
 */
const createLessonNote = async (req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const { videoTimestamp, noteContent } = req.body || {};

        const cleanContent = typeof noteContent === 'string' ? noteContent.trim() : '';
        if (!cleanContent) {
            return sendError(res, 400, 'Note content cannot be empty');
        }

        const access = await verifyCourseAccess(courseId, req.user, lessonId);
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        let parsedTimestamp = 0;
        if (videoTimestamp !== undefined && videoTimestamp !== null && videoTimestamp !== '') {
            const num = Number(videoTimestamp);
            if (!Number.isFinite(num) || num < 0) {
                return sendError(res, 400, 'Video timestamp must be a non-negative number');
            }
            parsedTimestamp = Math.floor(num);
        }

        const created = await StudentNote.create({
            studentId: req.user._id,
            courseId,
            lessonId,
            lessonTitle: access.lesson.title,
            videoTimestamp: parsedTimestamp,
            noteContent: cleanContent
        });

        const noteObj = typeof created.toObject === 'function' ? created.toObject() : created;

        return sendSuccess(res, 201, 'Timestamped note saved', {
            note: noteObj
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to save timestamped note', error);
    }
};

/**
 * PUT /api/notes/:noteId
 */
const updateNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        const { noteContent } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(noteId)) {
            return sendError(res, 400, 'Invalid note ID format');
        }

        const cleanContent = typeof noteContent === 'string' ? noteContent.trim() : '';
        if (!cleanContent) {
            return sendError(res, 400, 'Note content cannot be empty');
        }

        const existing = await StudentNote.findById(noteId).lean();
        if (!existing) {
            return sendError(res, 404, 'Note not found');
        }

        if (existing.studentId.toString() !== req.user._id.toString()) {
            return sendError(res, 403, 'Access Denied: You can only edit your own private notes');
        }

        const updated = await StudentNote.findByIdAndUpdate(
            noteId,
            { $set: { noteContent: cleanContent } },
            { new: true }
        ).lean();

        return sendSuccess(res, 200, 'Note updated successfully', { note: updated });
    } catch (error) {
        return sendError(res, 500, 'Failed to update note', error);
    }
};

/**
 * DELETE /api/notes/:noteId
 */
const deleteNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(noteId)) {
            return sendError(res, 400, 'Invalid note ID format');
        }

        const existing = await StudentNote.findById(noteId).lean();
        if (!existing) {
            return sendError(res, 404, 'Note not found');
        }

        if (existing.studentId.toString() !== req.user._id.toString()) {
            return sendError(res, 403, 'Access Denied: You can only delete your own private notes');
        }

        await StudentNote.findByIdAndDelete(noteId);

        return sendSuccess(res, 200, 'Note deleted successfully', { deletedId: noteId });
    } catch (error) {
        return sendError(res, 500, 'Failed to delete note', error);
    }
};

/**
 * GET /api/notes/:courseId/export
 * Builds a clean downloadable Markdown document of all student notes for the course.
 */
const exportCourseNotes = async (req, res) => {
    try {
        const { courseId } = req.params;

        const access = await verifyCourseAccess(courseId, req.user, null);
        if (access.error) {
            return sendError(res, access.error.status, access.error.message);
        }

        const notes = await StudentNote.find({
            studentId: req.user._id,
            courseId
        })
            .sort({ videoTimestamp: 1, createdAt: 1 })
            .lean();

        const course = access.course;
        const lessonOrderMap = new Map();
        let idx = 0;
        for (const ch of course.chapters || []) {
            for (const les of ch.lessons || []) {
                lessonOrderMap.set(les.lessonId, { order: idx++, title: les.title, chapterTitle: ch.title });
            }
        }

        const grouped = new Map();
        for (const n of notes) {
            const meta = lessonOrderMap.get(n.lessonId);
            const heading = meta
                ? `${meta.chapterTitle} — ${meta.title}`
                : n.lessonTitle || 'Course Lesson';
            if (!grouped.has(heading)) grouped.set(heading, []);
            grouped.get(heading).push(n);
        }

        const mdLines = [
            `# Study Notes: ${course.title}`,
            `> Learner: ${req.user.name || 'Student'} | Exported: ${new Date().toISOString().slice(0, 10)} | Total Notes: ${notes.length}`,
            ''
        ];

        if (notes.length === 0) {
            mdLines.push('_No notes saved yet for this course._');
        } else {
            for (const [sectionTitle, sectionNotes] of grouped.entries()) {
                mdLines.push(`## ${sectionTitle}`);
                mdLines.push('');
                for (const item of sectionNotes) {
                    mdLines.push(`- **[${formatTimestamp(item.videoTimestamp)}]** ${item.noteContent}`);
                }
                mdLines.push('');
            }
        }

        const safeSlug = (course.slug || 'course-notes').replace(/[^a-z0-9-_]/gi, '-');
        return sendSuccess(res, 200, 'Notes exported successfully', {
            filename: `${safeSlug}-notes.md`,
            courseTitle: course.title,
            noteCount: notes.length,
            markdown: mdLines.join('\n')
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to export notes', error);
    }
};

module.exports = {
    getCourseNotes,
    createLessonNote,
    updateNote,
    deleteNote,
    exportCourseNotes
};
