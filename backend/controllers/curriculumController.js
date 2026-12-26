const mongoose = require('mongoose');
const Course = require('../models/Course');
const CacheService = require('../services/CacheService');
const { sendSuccess, sendError } = require('../utils/apiResponse');
const { normalizeAndValidateQuiz } = require('../utils/quizValidator');

const createSubId = (prefix) =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

// Shared ownership & existence verification helper
const verifyCourseOwnership = async (courseId, user) => {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return { error: { status: 400, message: 'Invalid course ID format' } };
    }

    const course = await Course.findById(courseId)
        .select('instructorId chapters')
        .lean();

    if (!course) {
        return { error: { status: 404, message: 'Course not found' } };
    }

    if (
        user.role !== 'admin' &&
        course.instructorId.toString() !== user._id.toString()
    ) {
        return {
            error: {
                status: 403,
                message: 'Access Denied: You do not have permission to modify this curriculum'
            }
        };
    }

    return { course };
};

// 1. POST /api/courses/:id/chapters -> Atomic $push
const addChapter = async (req, res) => {
    try {
        const { id } = req.params;
        const { title, summary } = req.body;

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        if (!cleanTitle) {
            return sendError(res, 400, 'Chapter title is required');
        }

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const nextOrder = (course.chapters ? course.chapters.length : 0) + 1;
        const newChapter = {
            chapterId: createSubId('ch'),
            title: cleanTitle,
            order: nextOrder,
            summary: typeof summary === 'string' ? summary.trim() : '',
            lessons: []
        };

        const updatedCourse = await Course.findByIdAndUpdate(
            id,
            { $push: { chapters: newChapter } },
            { new: true }
        )
            .select('chapters')
            .lean();

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 201, 'Chapter added atomically', {
            chapter: newChapter,
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to add chapter', err);
    }
};

// 2. PUT /api/courses/:id/chapters/:chapterId -> Atomic $set
const updateChapter = async (req, res) => {
    try {
        const { id, chapterId } = req.params;
        const { title, summary, order } = req.body;

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const existingChapter = (course.chapters || []).find((c) => c.chapterId === chapterId);
        if (!existingChapter) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const setFields = {};
        if (title !== undefined) {
            const cleanTitle = typeof title === 'string' ? title.trim() : '';
            if (!cleanTitle) {
                return sendError(res, 400, 'Chapter title cannot be empty');
            }
            setFields['chapters.$.title'] = cleanTitle;
        }
        if (summary !== undefined) {
            setFields['chapters.$.summary'] = typeof summary === 'string' ? summary.trim() : '';
        }
        if (order !== undefined && !Number.isNaN(Number(order))) {
            setFields['chapters.$.order'] = Number(order);
        }

        if (Object.keys(setFields).length === 0) {
            return sendError(res, 400, 'No valid chapter fields provided to update');
        }

        const updatedCourse = await Course.findOneAndUpdate(
            { _id: id, 'chapters.chapterId': chapterId },
            { $set: setFields },
            { new: true }
        )
            .select('chapters')
            .lean();

        const updatedChapter = updatedCourse.chapters.find((c) => c.chapterId === chapterId);

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Chapter updated atomically', {
            chapter: updatedChapter,
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to update chapter', err);
    }
};

// 3. DELETE /api/courses/:id/chapters/:chapterId -> Atomic $pull
const deleteChapter = async (req, res) => {
    try {
        const { id, chapterId } = req.params;

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const exists = (course.chapters || []).some((c) => c.chapterId === chapterId);
        if (!exists) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const updatedCourse = await Course.findByIdAndUpdate(
            id,
            { $pull: { chapters: { chapterId } } },
            { new: true }
        )
            .select('chapters')
            .lean();

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Chapter removed atomically', {
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to delete chapter', err);
    }
};

// 4. POST /api/courses/:id/chapters/:chapterId/lessons -> Atomic $push
const addLesson = async (req, res) => {
    try {
        const { id, chapterId } = req.params;
        const {
            title,
            contentType,
            videoUrl,
            textContent,
            durationMinutes,
            isFreePreview,
            quiz,
            codePlayground
        } = req.body;

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        if (!cleanTitle) {
            return sendError(res, 400, 'Lesson title is required');
        }

        if (contentType && !['video', 'article', 'quiz'].includes(contentType)) {
            return sendError(res, 400, 'Content type must be video, article, or quiz');
        }

        const parsedDuration =
            durationMinutes === undefined || durationMinutes === '' ? 10 : Number(durationMinutes);
        if (Number.isNaN(parsedDuration) || parsedDuration < 1) {
            return sendError(res, 400, 'Duration must be at least 1 minute');
        }

        if (
            (!contentType || contentType === 'video') &&
            typeof videoUrl === 'string' &&
            videoUrl.trim() !== '' &&
            !/^https?:\/\/.+/i.test(videoUrl.trim())
        ) {
            return sendError(res, 400, 'Video URL must start with http:// or https://');
        }

        let validatedQuiz = null;
        if (quiz !== undefined && quiz !== null) {
            const quizCheck = normalizeAndValidateQuiz(quiz, { requireQuestions: true });
            if (!quizCheck.valid) {
                return sendError(res, 400, quizCheck.message);
            }
            validatedQuiz = quizCheck.quiz;
        }

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const targetChapter = (course.chapters || []).find((c) => c.chapterId === chapterId);
        if (!targetChapter) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const nextOrder = (targetChapter.lessons ? targetChapter.lessons.length : 0) + 1;
        const resolvedType = contentType || 'video';
        const newLesson = {
            lessonId: createSubId('les'),
            title: cleanTitle,
            order: nextOrder,
            contentType: resolvedType,
            videoUrl: typeof videoUrl === 'string' ? videoUrl.trim() : '',
            textContent: typeof textContent === 'string' ? textContent.trim() : '',
            quiz: resolvedType === 'quiz' ? validatedQuiz : null,
            codePlayground:
                codePlayground && codePlayground.enabled
                    ? {
                          enabled: true,
                          language: codePlayground.language === 'python' ? 'python' : 'javascript',
                          instructions: String(codePlayground.instructions || '').trim(),
                          starterCode: String(codePlayground.starterCode || ''),
                          testCases: Array.isArray(codePlayground.testCases)
                              ? codePlayground.testCases.slice(0, 10)
                              : []
                      }
                    : { enabled: false },
            durationMinutes: parsedDuration,
            isFreePreview: Boolean(isFreePreview)
        };

        const updatedCourse = await Course.findOneAndUpdate(
            { _id: id, 'chapters.chapterId': chapterId },
            { $push: { 'chapters.$.lessons': newLesson } },
            { new: true }
        )
            .select('chapters')
            .lean();

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 201, 'Lesson added atomically', {
            lesson: newLesson,
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to add lesson', err);
    }
};

// 5. PUT /api/courses/:id/chapters/:chapterId/lessons/:lessonId -> Atomic $set with arrayFilters
const updateLesson = async (req, res) => {
    try {
        const { id, chapterId, lessonId } = req.params;
        const {
            title,
            contentType,
            videoUrl,
            textContent,
            durationMinutes,
            isFreePreview,
            order,
            quiz,
            codePlayground
        } = req.body;

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const targetChapter = (course.chapters || []).find((c) => c.chapterId === chapterId);
        if (!targetChapter) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const targetLesson = (targetChapter.lessons || []).find((l) => l.lessonId === lessonId);
        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this chapter');
        }

        const setFields = {};
        if (title !== undefined) {
            const cleanTitle = typeof title === 'string' ? title.trim() : '';
            if (!cleanTitle) {
                return sendError(res, 400, 'Lesson title cannot be empty');
            }
            setFields['chapters.$[ch].lessons.$[les].title'] = cleanTitle;
        }
        if (contentType !== undefined) {
            if (!['video', 'article', 'quiz'].includes(contentType)) {
                return sendError(res, 400, 'Content type must be video, article, or quiz');
            }
            setFields['chapters.$[ch].lessons.$[les].contentType'] = contentType;
        }
        if (videoUrl !== undefined) {
            const cleanVideo = typeof videoUrl === 'string' ? videoUrl.trim() : '';
            if (cleanVideo !== '' && !/^https?:\/\/.+/i.test(cleanVideo)) {
                return sendError(res, 400, 'Video URL must start with http:// or https://');
            }
            setFields['chapters.$[ch].lessons.$[les].videoUrl'] = cleanVideo;
        }
        if (textContent !== undefined) {
            setFields['chapters.$[ch].lessons.$[les].textContent'] =
                typeof textContent === 'string' ? textContent.trim() : '';
        }
        if (durationMinutes !== undefined) {
            const parsedDuration = Number(durationMinutes);
            if (Number.isNaN(parsedDuration) || parsedDuration < 1) {
                return sendError(res, 400, 'Duration must be at least 1 minute');
            }
            setFields['chapters.$[ch].lessons.$[les].durationMinutes'] = parsedDuration;
        }
        if (isFreePreview !== undefined) {
            setFields['chapters.$[ch].lessons.$[les].isFreePreview'] = Boolean(isFreePreview);
        }
        if (order !== undefined && !Number.isNaN(Number(order))) {
            setFields['chapters.$[ch].lessons.$[les].order'] = Number(order);
        }
        if (quiz !== undefined) {
            if (quiz === null) {
                setFields['chapters.$[ch].lessons.$[les].quiz'] = null;
            } else {
                const quizCheck = normalizeAndValidateQuiz(quiz, { requireQuestions: true });
                if (!quizCheck.valid) {
                    return sendError(res, 400, quizCheck.message);
                }
                setFields['chapters.$[ch].lessons.$[les].quiz'] = quizCheck.quiz;
            }
        }
        if (codePlayground !== undefined) {
            setFields['chapters.$[ch].lessons.$[les].codePlayground'] =
                codePlayground && codePlayground.enabled
                    ? {
                          enabled: true,
                          language: codePlayground.language === 'python' ? 'python' : 'javascript',
                          instructions: String(codePlayground.instructions || '').trim(),
                          starterCode: String(codePlayground.starterCode || ''),
                          testCases: Array.isArray(codePlayground.testCases)
                              ? codePlayground.testCases.slice(0, 10)
                              : []
                      }
                    : { enabled: false };
        }

        if (Object.keys(setFields).length === 0) {
            return sendError(res, 400, 'No valid lesson fields provided to update');
        }

        const updatedCourse = await Course.findOneAndUpdate(
            { _id: id },
            { $set: setFields },
            {
                new: true,
                arrayFilters: [
                    { 'ch.chapterId': chapterId },
                    { 'les.lessonId': lessonId }
                ]
            }
        )
            .select('chapters')
            .lean();

        const updatedChapter = updatedCourse.chapters.find((c) => c.chapterId === chapterId);
        const updatedLesson = updatedChapter?.lessons.find((l) => l.lessonId === lessonId);

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Lesson updated atomically without modifying siblings', {
            lesson: updatedLesson,
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to update lesson', err);
    }
};

// 6. DELETE /api/courses/:id/chapters/:chapterId/lessons/:lessonId -> Atomic $pull
const deleteLesson = async (req, res) => {
    try {
        const { id, chapterId, lessonId } = req.params;

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const targetChapter = (course.chapters || []).find((c) => c.chapterId === chapterId);
        if (!targetChapter) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const exists = (targetChapter.lessons || []).some((l) => l.lessonId === lessonId);
        if (!exists) {
            return sendError(res, 404, 'Lesson not found in this chapter');
        }

        const updatedCourse = await Course.findOneAndUpdate(
            { _id: id, 'chapters.chapterId': chapterId },
            { $pull: { 'chapters.$.lessons': { lessonId } } },
            { new: true }
        )
            .select('chapters')
            .lean();

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Lesson deleted atomically', {
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to delete lesson', err);
    }
};

// 7. PUT /api/courses/:id/curriculum/reorder -> Persist reordered chapters or sample template
const syncCurriculumOrder = async (req, res) => {
    try {
        const { id } = req.params;
        const { chapters } = req.body;

        if (!Array.isArray(chapters)) {
            return sendError(res, 400, 'Chapters array is required');
        }

        const { error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        for (const ch of chapters) {
            if (!ch || typeof ch.title !== 'string' || !ch.title.trim()) {
                return sendError(res, 400, 'Every chapter must have a non-empty title');
            }
            if (Array.isArray(ch.lessons)) {
                for (const les of ch.lessons) {
                    if (!les || typeof les.title !== 'string' || !les.title.trim()) {
                        return sendError(res, 400, 'Every lesson must have a non-empty title');
                    }
                }
            }
        }

        const normalized = chapters.map((ch, cIdx) => ({
            chapterId: ch.chapterId || createSubId('ch'),
            title: ch.title.trim(),
            order: cIdx + 1,
            summary: typeof ch.summary === 'string' ? ch.summary.trim() : '',
            lessons: (Array.isArray(ch.lessons) ? ch.lessons : []).map((les, lIdx) => {
                const resolvedType = ['video', 'article', 'quiz'].includes(les.contentType)
                    ? les.contentType
                    : 'video';
                let preservedQuiz = null;
                if (resolvedType === 'quiz' && les.quiz) {
                    const quizCheck = normalizeAndValidateQuiz(les.quiz, { requireQuestions: false });
                    if (quizCheck.valid) {
                        preservedQuiz = quizCheck.quiz;
                    }
                }
                return {
                    lessonId: les.lessonId || createSubId('les'),
                    title: les.title.trim(),
                    order: lIdx + 1,
                    contentType: resolvedType,
                    videoUrl: typeof les.videoUrl === 'string' ? les.videoUrl.trim() : '',
                    textContent: typeof les.textContent === 'string' ? les.textContent.trim() : '',
                    quiz: preservedQuiz,
                    durationMinutes: Number(les.durationMinutes) > 0 ? Number(les.durationMinutes) : 10,
                    isFreePreview: Boolean(les.isFreePreview)
                };
            })
        }));

        const updatedCourse = await Course.findByIdAndUpdate(
            id,
            { $set: { chapters: normalized } },
            { new: true }
        )
            .select('chapters')
            .lean();

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Curriculum structure saved', {
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to sync curriculum structure', err);
    }
};

// 8. PUT /api/courses/:id/chapters/:chapterId/lessons/:lessonId/quiz -> Atomic quiz question bank save
const saveLessonQuiz = async (req, res) => {
    try {
        const { id, chapterId, lessonId } = req.params;

        const quizCheck = normalizeAndValidateQuiz(req.body, { requireQuestions: true });
        if (!quizCheck.valid) {
            return sendError(res, 400, quizCheck.message);
        }

        const { course, error } = await verifyCourseOwnership(id, req.user);
        if (error) {
            return sendError(res, error.status, error.message);
        }

        const targetChapter = (course.chapters || []).find((c) => c.chapterId === chapterId);
        if (!targetChapter) {
            return sendError(res, 404, 'Chapter not found in this course');
        }

        const targetLesson = (targetChapter.lessons || []).find((l) => l.lessonId === lessonId);
        if (!targetLesson) {
            return sendError(res, 404, 'Lesson not found in this chapter');
        }

        const updatedCourse = await Course.findOneAndUpdate(
            { _id: id },
            {
                $set: {
                    'chapters.$[ch].lessons.$[les].contentType': 'quiz',
                    'chapters.$[ch].lessons.$[les].quiz': quizCheck.quiz
                }
            },
            {
                new: true,
                arrayFilters: [
                    { 'ch.chapterId': chapterId },
                    { 'les.lessonId': lessonId }
                ]
            }
        )
            .select('chapters')
            .lean();

        const updatedChapter = updatedCourse.chapters.find((c) => c.chapterId === chapterId);
        const updatedLesson = updatedChapter?.lessons.find((l) => l.lessonId === lessonId);

        await CacheService.invalidateCourseCatalogCache();

        return sendSuccess(res, 200, 'Quiz question bank saved atomically', {
            quiz: updatedLesson?.quiz || quizCheck.quiz,
            lesson: updatedLesson,
            chapters: updatedCourse.chapters
        });
    } catch (err) {
        return sendError(res, 500, 'Failed to save quiz question bank', err);
    }
};

module.exports = {
    addChapter,
    updateChapter,
    deleteChapter,
    addLesson,
    updateLesson,
    deleteLesson,
    syncCurriculumOrder,
    saveLessonQuiz
};
