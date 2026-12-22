const express = require('express');
const { protect } = require('../middleware/auth');
const {
    claimOrGetCourseCertificate,
    getMyCertificates,
    verifyPublicCertificate
} = require('../controllers/certificateController');

const router = express.Router();

// Public credential verification endpoint
router.get('/verify/:certificateId', verifyPublicCertificate);

// Protected student certificate routes
router.get('/my', protect, getMyCertificates);
router.get('/course/:courseId', protect, claimOrGetCourseCertificate);
router.post('/claim/:courseId', protect, claimOrGetCourseCertificate);

module.exports = router;
