import mongoose from 'mongoose';

// A question authored by a teacher. Objective types are graded by the server; a short
// answer is marked by the teacher.
const questionSchema = new mongoose.Schema({
  prompt: { type: String, required: true, trim: true, maxlength: 1000 },
  type: { type: String, enum: ['single', 'multiple', 'truefalse', 'short'], default: 'single' },
  options: { type: [String], default: [] },
  // Indices into options for objective questions; `modelAnswer` is the teacher's guide
  // for a short answer and is shown after review.
  correct: { type: [Number], default: [] },
  modelAnswer: { type: String, default: '', maxlength: 2000 },
  marks: { type: Number, default: 1, min: 0, max: 100 },
  negativeMarks: { type: Number, default: 0, min: 0, max: 100 },
  explanation: { type: String, default: '', maxlength: 1000 }
});

// A quiz, test or assignment set by a teacher on one of their courses.
const assessmentSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 3000 },
    kind: { type: String, enum: ['quiz', 'test', 'assignment'], default: 'quiz' },
    questions: { type: [questionSchema], default: [] },
    maxMarks: { type: Number, default: 0, min: 0 },
    durationMinutes: { type: Number, default: 0, min: 0, max: 600 },
    attemptsAllowed: { type: Number, default: 3, min: 1, max: 20 },
    shuffleQuestions: { type: Boolean, default: true },
    negativeMarking: { type: Boolean, default: false },
    availableFrom: { type: Date, default: null },
    dueAt: { type: Date, default: null },
    allowLate: { type: Boolean, default: false },
    published: { type: Boolean, default: false }
  },
  { timestamps: true }
);

assessmentSchema.index({ course: 1, kind: 1, createdAt: -1 });

assessmentSchema.pre('save', function recalculateMaxMarks() {
  if (this.isModified('questions')) {
    this.maxMarks = this.questions.reduce((sum, question) => sum + (question.marks || 0), 0);
  }
});

export default mongoose.model('Assessment', assessmentSchema);
