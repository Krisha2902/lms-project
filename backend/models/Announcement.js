const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Course ID is required'],
            index: true
        },
        instructorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Instructor ID is required'],
            index: true
        },
        instructorName: {
            type: String,
            default: 'Course Instructor',
            trim: true
        },
        title: {
            type: String,
            required: [true, 'Announcement title is required'],
            trim: true,
            maxlength: [160, 'Announcement title cannot exceed 160 characters']
        },
        message: {
            type: String,
            required: [true, 'Announcement message is required'],
            trim: true,
            maxlength: [2000, 'Announcement message cannot exceed 2000 characters']
        },
        priority: {
            type: String,
            enum: ['info', 'important', 'update'],
            default: 'info'
        }
    },
    {
        timestamps: true
    }
);

announcementSchema.index({ courseId: 1, createdAt: -1 });

const Announcement = mongoose.model('Announcement', announcementSchema);

module.exports = Announcement;
