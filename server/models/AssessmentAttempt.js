import mongoose from 'mongoose';

// One attempt at an assessment. The server stores the questions it handed out, the
// answers it received and every mark it awarded, so a score can never come from the
// browser.
const answerSchema = new mongoose.Schema(
  {
    question: { type: mongoose.Schema.Types.ObjectId, required: true },
    selected: { type: [Number], default: [] },
    text: { type: String, default: '', maxlength: 20000 },
    awarded: { type: Number, default: null },
    correct: { type: Boolean, default: null }
  },
  { _id: false }
);

const attemptSchema = new mongoose.Schema(
  {
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    // The paper this student was given, in order, with options already shuffled.
    paper: { type: [mongoose.Schema.Types.Mixed], default: [] },
    answers: { type: [answerSchema], default: [] },
    status: {
      type: String,
      enum: ['in_progress', 'graded', 'pending_review', 'reviewed'],
      default: 'in_progress'
    },
    autoMarks: { type: Number, default: 0 },
    manualMarks: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 0 },
    marks: { type: Number, default: null },
    feedback: { type: String, default: '', maxlength: 4000 },
    attachment: {
      name: { type: String, default: '' },
      type: { type: String, default: '' },
      size: { type: Number, default: 0 },
      data: { type: String, default: '' }
    },
    startedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    releasedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

attemptSchema.index({ assessment: 1, student: 1, createdAt: -1 });

export default mongoose.model('AssessmentAttempt', attemptSchema);
