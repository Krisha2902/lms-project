const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema(
    {
        certificateId: {
            type: String,
            required: [true, 'Certificate ID is required'],
            unique: true,
            trim: true
        },
        verificationHash: {
            type: String,
            required: [true, 'Verification hash is required'],
            trim: true
        },
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Student ID is required'],
            index: true
        },
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Course ID is required'],
            index: true
        },
        studentName: {
            type: String,
            required: [true, 'Student name is required'],
            trim: true
        },
        courseTitle: {
            type: String,
            required: [true, 'Course title is required'],
            trim: true
        },
        instructorName: {
            type: String,
            default: 'Axlero LMS Faculty',
            trim: true
        },
        completionDate: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

// Compound unique index enforces immutability: max one certificate per student per course
certificateSchema.index({ studentId: 1, courseId: 1 }, { unique: true });

const Certificate = mongoose.model('Certificate', certificateSchema);

module.exports = Certificate;
