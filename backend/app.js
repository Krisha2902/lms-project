const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const progressRoutes = require('./routes/progressRoutes');
const quizRoutes = require('./routes/quizRoutes');
const certificateRoutes = require('./routes/certificateRoutes');
const discussionRoutes = require('./routes/discussionRoutes');
const aiRoutes = require('./routes/aiRoutes');
const noteRoutes = require('./routes/noteRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const realtimeRoutes = require('./routes/realtimeRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const {
    securityHeaders,
    sanitizeRequest,
    createRateLimiter
} = require('./middleware/security');
const { createCompressionMiddleware } = require('./middleware/compression');
const CacheService = require('./services/CacheService');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorHandler');

const app = express();

// Global Security, Compression, Parsing, Sanitization & Rate-Limiting Middlewares
app.use(securityHeaders);
app.use(cors());
app.use(createCompressionMiddleware());
app.use(express.json({ limit: '2mb' }));
app.use(sanitizeRequest);

const apiRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 300,
    keyPrefix: 'api'
});

const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 60,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please wait a few minutes and try again.'
});

app.use('/api', apiRateLimiter);

// Base Health & Cache Telemetry Check
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'Axlero LMS API Server is running',
        version: '2.0.0-master-release'
    });
});

app.get('/api/health/cache', (req, res) => {
    res.json({
        success: true,
        version: '2.0.0-master-release',
        uptimeSeconds: Math.round(process.uptime()),
        cache: CacheService.getStats()
    });
});

// Mount Routes
app.use('/api/auth', authRateLimiter, authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/discussions', discussionRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/notes', noteRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/realtime', realtimeRoutes);
app.use('/api/reviews', reviewRoutes);

// 404 & Global Exception Handlers
app.use(notFoundHandler);
app.use(globalErrorHandler);

module.exports = app;
