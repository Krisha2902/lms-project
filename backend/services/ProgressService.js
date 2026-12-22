const mongoose = require('mongoose');
const Progress = require('../models/Progress');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const QuizSubmission = require('../models/QuizSubmission');
const { canRunCertificateQueries, issueCertificateForCourse } = require('./CertificateService');

/**
 * Flatten a course's chapters and lessons into strict sequential order.
 */
function flattenCourseLessons(course) {
    const chapters = [...(course?.chapters || [])].sort(
        (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );
    const ordered = [];

    for (const ch of chapters) {
        const lessons = [...(ch.lessons || [])].sort(
            (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
        );
        for (const les of lessons) {
            ordered.push({
                lessonId: les.lessonId,
                title: les.title,
                contentType: les.contentType,
                chapterId: ch.chapterId,
                chapterTitle: ch.title,
                hasQuizQuestions:
                    les.contentType === 'quiz' &&
                    Array.isArray(les.quiz?.questions) &&
                    les.quiz.questions.length > 0
            });
        }
    }

    return ordered;
}

/**
 * Format Progress document consistently for API responses.
 */
function formatProgressPayload(doc, totalLessons) {
    const completedLessonIds = [];
    const seen = new Set();

    for (const entry of doc?.completedLessons || []) {
        const id = typeof entry === 'string' ? entry : entry?.lessonId;
        if (id && !seen.has(id)) {
            seen.add(id);
            completedLessonIds.push(id);
        }
    }

    return {
        courseId: doc.courseId,
        studentId: doc.studentId,
        completedLessons: doc.completedLessons || [],
        completedLessonIds,
        currentLessonId: doc.currentLessonId || null,
        percentage: Math.round(doc.percentage || 0),
        isCompleted: Boolean(doc.isCompleted),
        completedCount: completedLessonIds.length,
        totalLessons
    };
}

/**
 * Create a service error with an explicit HTTP status code.
 */
function serviceError(statusCode, message, extra = {}) {
    const err = new Error(message);
    err.statusCode = statusCode;
    Object.assign(err, extra);
    return err;
}

/**
 * Linear Progression State Machine:
 * 1. Validates enrollment (or instructor/admin ownership) & lesson existence
 * 2. Enforces strict prerequisite order (lessons 0..n-1 must already be completed)
 * 3. Atomically appends lesson via $addToSet without duplicate counts
 * 4. Recalculates percentage = Math.round((completed / total) * 100) & syncs completion state
 */
async function completeLesson({ user, courseId, lessonId, quizPassedVerified = false }) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw serviceError(400, 'Invalid course ID format');
    }

    if (!lessonId || typeof lessonId !== 'string' || !lessonId.trim()) {
        throw serviceError(400, 'Lesson ID is required');
    }

    const cleanLessonId = lessonId.trim();
    const studentId = user._id;

    const course = await Course.findById(courseId)
        .select('title instructorId chapters')
        .lean();

    if (!course) {
        throw serviceError(404, 'Course not found');
    }

    const isOwnerOrAdmin =
        user.role === 'admin' ||
        (course.instructorId && course.instructorId.toString() === studentId.toString());

    if (!isOwnerOrAdmin) {
        const enrollment = await Enrollment.findOne({
            studentId,
            courseId,
            status: { $in: ['active', 'completed'] }
        }).lean();

        if (!enrollment) {
            throw serviceError(
                403,
                'Access Denied: You must be enrolled in this course to record lesson progress'
            );
        }
    }

    const flatLessons = flattenCourseLessons(course);
    if (flatLessons.length === 0) {
        throw serviceError(400, 'This course has no lessons to complete');
    }

    const targetIndex = flatLessons.findIndex((l) => l.lessonId === cleanLessonId);
    if (targetIndex === -1) {
        throw serviceError(404, 'Lesson not found in this course');
    }

    const targetLesson = flatLessons[targetIndex];

    // Ensure progress record exists for this student & course
    let progressDoc = await Progress.findOneAndUpdate(
        { studentId, courseId },
        {
            $setOnInsert: {
                studentId,
                courseId,
                completedLessons: [],
                currentLessonId: flatLessons[0].lessonId,
                percentage: 0,
                isCompleted: false
            }
        },
        { upsert: true, new: true }
    );

    const completedSet = new Set(
        (progressDoc.completedLessons || []).map((item) => item.lessonId || item)
    );

    // Strict Linear Prerequisite Enforcement: all prior lessons 0..targetIndex-1 must be completed
    for (let i = 0; i < targetIndex; i += 1) {
        const prereq = flatLessons[i];
        if (!completedSet.has(prereq.lessonId)) {
            throw serviceError(
                400,
                `Prerequisite incomplete: Complete "${prereq.title}" before completing "${targetLesson.title}"`,
                { missingLessonId: prereq.lessonId }
            );
        }
    }

    const alreadyCompleted = completedSet.has(cleanLessonId);

    // Enforce quiz pass gate if this lesson has configured quiz questions
    if (!isOwnerOrAdmin && !alreadyCompleted && targetLesson.hasQuizQuestions && !quizPassedVerified) {
        const passedSub = await QuizSubmission.findOne({
            studentId,
            courseId,
            lessonId: cleanLessonId,
            passed: true
        }).lean();

        if (!passedSub) {
            throw serviceError(
                403,
                'Quiz not passed: Pass the module assessment quiz before marking this lesson complete'
            );
        }
    }

    // Atomic $addToSet update guarded so concurrent requests cannot insert duplicate lessonIds
    if (!alreadyCompleted) {
        const updated = await Progress.findOneAndUpdate(
            {
                studentId,
                courseId,
                'completedLessons.lessonId': { $ne: cleanLessonId }
            },
            {
                $addToSet: {
                    completedLessons: {
                        lessonId: cleanLessonId,
                        completedAt: new Date()
                    }
                }
            },
            { new: true }
        );

        if (updated) {
            progressDoc = updated;
        } else {
            progressDoc = await Progress.findOne({ studentId, courseId });
        }
    }

    // Recompute unique valid completed count & exact percentage
    const updatedCompletedIds = new Set(
        (progressDoc.completedLessons || []).map((item) => item.lessonId || item)
    );
    const validCompletedCount = flatLessons.filter((l) =>
        updatedCompletedIds.has(l.lessonId)
    ).length;

    const totalLessons = flatLessons.length;
    const percentage = Math.min(100, Math.round((validCompletedCount / totalLessons) * 100));
    const isCompleted = validCompletedCount >= totalLessons;

    const nextIncomplete = flatLessons.find((l) => !updatedCompletedIds.has(l.lessonId));
    const nextLessonId = nextIncomplete ? nextIncomplete.lessonId : cleanLessonId;

    progressDoc = await Progress.findOneAndUpdate(
        { studentId, courseId },
        {
            $set: {
                percentage,
                isCompleted,
                currentLessonId: nextLessonId
            }
        },
        { new: true }
    );

    // Sync Enrollment status when course reaches 100%
    if (isCompleted && !isOwnerOrAdmin) {
        await Enrollment.findOneAndUpdate(
            { studentId, courseId, status: 'active' },
            { $set: { status: 'completed', lastAccessedAt: new Date() } }
        );
    } else if (!isOwnerOrAdmin) {
        await Enrollment.findOneAndUpdate(
            { studentId, courseId },
            { $set: { lastAccessedAt: new Date() } }
        );
    }

    // Automatically generate immutable Certificate of Completion at 100%
    let issuedCertificate = null;
    if (isCompleted && canRunCertificateQueries()) {
        try {
            const certResult = await issueCertificateForCourse({
                user,
                courseId,
                forceVerifiedComplete: true
            });
            issuedCertificate = certResult?.certificate || null;
        } catch {
            // Do not block progress completion response if certificate hook is unavailable
        }
    }

    return {
        alreadyCompleted,
        nextLessonId: nextIncomplete ? nextIncomplete.lessonId : null,
        progress: formatProgressPayload(progressDoc, totalLessons),
        certificate: issuedCertificate
    };
}

/**
 * Determine which lesson the student should auto-resume at upon opening the classroom:
 * Prioritizes an unlocked incomplete `currentLessonId`, otherwise the first incomplete lesson.
 */
function resolveResumeLessonId(flatLessons, completedLessonIds = [], currentLessonId = null) {
    if (!Array.isArray(flatLessons) || flatLessons.length === 0) return null;

    const completedSet = new Set(
        completedLessonIds.map((item) => (typeof item === 'string' ? item : item?.lessonId))
    );

    const firstIncompleteIdx = flatLessons.findIndex((l) => !completedSet.has(l.lessonId));

    // All lessons completed: honor currentLessonId if valid, else fall back to first lesson
    if (firstIncompleteIdx === -1) {
        const hasCurrent = currentLessonId && flatLessons.some((l) => l.lessonId === currentLessonId);
        return hasCurrent ? currentLessonId : flatLessons[0].lessonId;
    }

    if (currentLessonId) {
        const currentIdx = flatLessons.findIndex((l) => l.lessonId === currentLessonId);
        if (currentIdx !== -1 && currentIdx <= firstIncompleteIdx && !completedSet.has(currentLessonId)) {
            return currentLessonId;
        }
    }

    return flatLessons[firstIncompleteIdx].lessonId;
}

/**
 * Retrieve structured progress state for a student & course.
 */
async function getCourseProgress({ user, courseId }) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw serviceError(400, 'Invalid course ID format');
    }

    const course = await Course.findById(courseId)
        .select('title instructorId chapters')
        .lean();

    if (!course) {
        throw serviceError(404, 'Course not found');
    }

    const flatLessons = flattenCourseLessons(course);
    const prog = await Progress.findOne({ studentId: user._id, courseId }).lean();

    if (!prog) {
        const firstId = flatLessons[0]?.lessonId || null;
        return {
            courseId,
            studentId: user._id,
            completedLessons: [],
            completedLessonIds: [],
            currentLessonId: firstId,
            resumeLessonId: firstId,
            percentage: 0,
            isCompleted: false,
            completedCount: 0,
            totalLessons: flatLessons.length
        };
    }

    const formatted = formatProgressPayload(prog, flatLessons.length);
    return {
        ...formatted,
        resumeLessonId: resolveResumeLessonId(
            flatLessons,
            formatted.completedLessonIds,
            formatted.currentLessonId
        )
    };
}

/**
 * Persist the student's active lesson cursor for accurate cross-device auto-resume (< 150ms).
 * Enforces enrollment and linear unlock checks before updating currentLessonId.
 */
async function setCurrentLesson({ user, courseId, lessonId }) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw serviceError(400, 'Invalid course ID format');
    }

    if (!lessonId || typeof lessonId !== 'string' || !lessonId.trim()) {
        throw serviceError(400, 'Lesson ID is required');
    }

    const cleanLessonId = lessonId.trim();
    const studentId = user._id;

    const course = await Course.findById(courseId)
        .select('instructorId chapters')
        .lean();

    if (!course) {
        throw serviceError(404, 'Course not found');
    }

    const isOwnerOrAdmin =
        user.role === 'admin' ||
        (course.instructorId && course.instructorId.toString() === studentId.toString());

    if (!isOwnerOrAdmin) {
        const enrollment = await Enrollment.findOne({
            studentId,
            courseId,
            status: { $in: ['active', 'completed'] }
        }).lean();

        if (!enrollment) {
            throw serviceError(
                403,
                'Access Denied: You must be enrolled in this course to sync classroom state'
            );
        }
    }

    const flatLessons = flattenCourseLessons(course);
    const targetIdx = flatLessons.findIndex((l) => l.lessonId === cleanLessonId);
    if (targetIdx === -1) {
        throw serviceError(404, 'Lesson not found in this course');
    }

    // Lookup existing progress to confirm linear unlock boundary
    const existing = await Progress.findOne({ studentId, courseId }).lean();
    const completedSet = new Set(
        (existing?.completedLessons || []).map((item) => item.lessonId || item)
    );
    let firstIncompleteIdx = flatLessons.findIndex((l) => !completedSet.has(l.lessonId));
    if (firstIncompleteIdx === -1) firstIncompleteIdx = flatLessons.length;

    const targetLessonMeta = course.chapters
        ?.flatMap((c) => c.lessons || [])
        .find((l) => l.lessonId === cleanLessonId);
    const isUnlocked =
        isOwnerOrAdmin ||
        completedSet.has(cleanLessonId) ||
        targetIdx <= firstIncompleteIdx ||
        Boolean(targetLessonMeta?.isFreePreview);

    if (!isUnlocked) {
        throw serviceError(
            403,
            'Lesson is locked. Complete previous lessons first to activate this lesson.'
        );
    }

    const updatedDoc = await Progress.findOneAndUpdate(
        { studentId, courseId },
        {
            $set: { currentLessonId: cleanLessonId },
            $setOnInsert: {
                studentId,
                courseId,
                completedLessons: [],
                percentage: 0,
                isCompleted: false
            }
        },
        { upsert: true, new: true }
    );

    const formatted = formatProgressPayload(updatedDoc, flatLessons.length);
    return {
        currentLessonId: cleanLessonId,
        resumeLessonId: resolveResumeLessonId(
            flatLessons,
            formatted.completedLessonIds,
            cleanLessonId
        ),
        progress: formatted
    };
}

module.exports = {
    flattenCourseLessons,
    resolveResumeLessonId,
    completeLesson,
    getCourseProgress,
    setCurrentLesson
};
