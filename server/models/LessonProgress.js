import mongoose from 'mongoose';

// One row per student per lesson. Playback position is what lets a lesson resume;
// `completed` is only set once enough of the video has actually been watched.
const lessonProgressSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    lesson: { type: mongoose.Schema.Types.ObjectId, required: true },
    sectionIndex: { type: Number, default: 0 },
    lessonIndex: { type: Number, default: 0 },
    positionSeconds: { type: Number, default: 0, min: 0 },
    watchedSeconds: { type: Number, default: 0, min: 0 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    lastWatchedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

lessonProgressSchema.index({ student: 1, lesson: 1 }, { unique: true });
lessonProgressSchema.index({ student: 1, lastWatchedAt: -1 });

export default mongoose.model('LessonProgress', lessonProgressSchema);
