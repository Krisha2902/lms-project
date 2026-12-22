const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const progressRoutes = require('./routes/progressRoutes');
const quizRoutes = require('./routes/quizRoutes');
const certificateRoutes = require('./routes/certificateRoutes');
const { sendError } = require('./utils/apiResponse');

const app = express();

// Global Middlewares
app.use(cors());
app.use(express.json());

// Base Health Check
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'Axlero LMS API Server is running',
        version: '1.0.0'
    });
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/certificates', certificateRoutes);

// 404 Route Handler
app.use((req, res) => {
    sendError(res, 404, `Route not found: ${req.originalUrl}`);
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error('Unhandled Error:', err);
    sendError(res, err.statusCode || 500, err.message || 'Internal Server Error', err);
});

module.exports = app;
