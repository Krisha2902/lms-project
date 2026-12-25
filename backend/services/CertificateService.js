const crypto = require('crypto');
const mongoose = require('mongoose');
const Certificate = require('../models/Certificate');
const Course = require('../models/Course');
const Progress = require('../models/Progress');
const User = require('../models/User');
const { dispatchNotification } = require('./RealtimeService');

function serviceError(statusCode, message) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

function generateCertificateId() {
    const partA = crypto.randomBytes(3).toString('hex').toUpperCase();
    const partB = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `LUMA-${partA}-${partB}`;
}

function computeVerificationHash({ studentId, courseId, certificateId, completionDate }) {
    const secret = process.env.JWT_SECRET || 'luma_certificate_verification_secret';
    return crypto
        .createHmac('sha256', secret)
        .update(`${studentId}:${courseId}:${certificateId}:${new Date(completionDate).toISOString()}`)
        .digest('hex')
        .slice(0, 32)
        .toUpperCase();
}

/**
 * Determine whether Certificate queries can run cleanly in the current runtime
 * (connected MongoDB OR explicitly mocked static methods in unit test suites).
 */
function canRunCertificateQueries() {
    return (
        mongoose.connection.readyState === 1 ||
        Certificate.findOne !== mongoose.Model.findOne
    );
}

/**
 * Idempotently issue an immutable Certificate of Completion once progress === 100%.
 */
async function issueCertificateForCourse({ user, courseId, forceVerifiedComplete = false }) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw serviceError(400, 'Invalid course ID format');
    }

    const studentId = user._id;

    // 1. Return existing immutable certificate if already issued
    const existing = await Certificate.findOne({ studentId, courseId }).lean();
    if (existing) {
        return { certificate: existing, isNew: false };
    }

    // 2. Verify 100% completion unless already validated in the same completion transaction
    if (!forceVerifiedComplete) {
        const progress = await Progress.findOne({ studentId, courseId }).lean();
        if (!progress || !progress.isCompleted || Math.round(progress.percentage || 0) < 100) {
            throw serviceError(
                403,
                'Certificate locked: Complete 100% of course lessons and quizzes to claim your certificate'
            );
        }
    }

    // 3. Gather authoritative course, student, and instructor names
    const course = await Course.findById(courseId)
        .select('title instructorId')
        .lean();

    if (!course) {
        throw serviceError(404, 'Course not found');
    }

    let studentName = user.name || '';
    if (!studentName) {
        const studentDoc = await User.findById(studentId).select('name').lean();
        studentName = studentDoc?.name || 'Axlero Learner';
    }

    let instructorName = 'Axlero LMS Faculty';
    if (course.instructorId) {
        const instDoc = await User.findById(course.instructorId).select('name').lean();
        if (instDoc?.name) {
            instructorName = instDoc.name;
        }
    }

    const certificateId = generateCertificateId();
    const completionDate = new Date();
    const verificationHash = computeVerificationHash({
        studentId: studentId.toString(),
        courseId: courseId.toString(),
        certificateId,
        completionDate
    });

    try {
        const created = await Certificate.create({
            certificateId,
            verificationHash,
            studentId,
            courseId,
            studentName,
            courseTitle: course.title,
            instructorName,
            completionDate
        });
        const certObj = typeof created.toObject === 'function' ? created.toObject() : created;

        await dispatchNotification({
            recipientId: studentId,
            courseId,
            type: 'certificate',
            title: `Certificate Earned: ${course.title}`,
            message: `Verified credential ${certificateId} is ready to view & download.`,
            link: `/learn/${courseId}`
        });

        return {
            certificate: certObj,
            isNew: true
        };
    } catch (err) {
        if (err.code === 11000) {
            const raceWinner = await Certificate.findOne({ studentId, courseId }).lean();
            if (raceWinner) {
                return { certificate: raceWinner, isNew: false };
            }
        }
        throw err;
    }
}

module.exports = {
    canRunCertificateQueries,
    issueCertificateForCourse
};
