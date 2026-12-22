const mongoose = require('mongoose');
const Certificate = require('../models/Certificate');
const { issueCertificateForCourse } = require('../services/CertificateService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

/**
 * Claim or retrieve immutable Certificate of Completion for a course (requires 100% progress).
 * POST /api/certificates/claim/:courseId  and  GET /api/certificates/course/:courseId
 */
const claimOrGetCourseCertificate = async (req, res) => {
    try {
        const { courseId } = req.params;
        const { certificate, isNew } = await issueCertificateForCourse({
            user: req.user,
            courseId,
            forceVerifiedComplete: false
        });

        return sendSuccess(
            res,
            isNew ? 201 : 200,
            isNew ? 'Certificate of Completion issued!' : 'Certificate retrieved successfully',
            { certificate, isNew }
        );
    } catch (error) {
        if (error.statusCode) {
            return sendError(res, error.statusCode, error.message);
        }
        return sendError(res, 500, 'Failed to process certificate request', error);
    }
};

/**
 * List all certificates earned by the logged-in student.
 * GET /api/certificates/my
 */
const getMyCertificates = async (req, res) => {
    try {
        const certificates = await Certificate.find({ studentId: req.user._id })
            .sort({ completionDate: -1 })
            .lean();

        return sendSuccess(res, 200, 'Certificates retrieved successfully', {
            count: certificates.length,
            certificates
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to fetch certificates', error);
    }
};

/**
 * Public verification endpoint for employers/recruiters.
 * GET /api/certificates/verify/:certificateId
 */
const verifyPublicCertificate = async (req, res) => {
    try {
        const { certificateId } = req.params;
        const cleanId = typeof certificateId === 'string' ? certificateId.trim().toUpperCase() : '';

        if (!cleanId) {
            return sendError(res, 400, 'Certificate ID is required');
        }

        const cert = await Certificate.findOne({ certificateId: cleanId })
            .select('certificateId verificationHash studentName courseTitle instructorName completionDate')
            .lean();

        if (!cert) {
            return sendError(res, 404, 'Certificate record not found or invalid ID');
        }

        return sendSuccess(res, 200, 'Certificate verified successfully', {
            valid: true,
            certificate: cert
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to verify certificate', error);
    }
};

module.exports = {
    claimOrGetCourseCertificate,
    getMyCertificates,
    verifyPublicCertificate
};
