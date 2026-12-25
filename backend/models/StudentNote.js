const mongoose = require('mongoose');

const studentNoteSchema = new mongoose.Schema(
    {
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
        lessonId: {
            type: String,
            required: [true, 'Lesson ID is required'],
            trim: true,
            index: true
        },
        lessonTitle: {
            type: String,
            default: '',
            trim: true
        },
        videoTimestamp: {
            type: Number,
            min: 0,
            default: 0
        },
        noteContent: {
            type: String,
            required: [true, 'Note content is required'],
            trim: true,
            maxlength: [5000, 'Note cannot exceed 5000 characters']
        }
    },
    {
        timestamps: true
    }
);

// Fast lookup index for student's private timestamped notes per course and lesson
studentNoteSchema.index({ studentId: 1, courseId: 1, lessonId: 1, videoTimestamp: 1 });

const StudentNote = mongoose.model('StudentNote', studentNoteSchema);

module.exports = StudentNote;
