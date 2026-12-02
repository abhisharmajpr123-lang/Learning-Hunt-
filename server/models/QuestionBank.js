import mongoose from 'mongoose';

// A teacher's reusable, manually written questions for one course. Assessments copy
// questions from a bank, so editing a bank never rewrites a paper already sat.
const bankQuestionSchema = new mongoose.Schema({
  prompt: { type: String, required: true, trim: true, maxlength: 1000 },
  type: { type: String, enum: ['single', 'multiple', 'truefalse', 'short'], default: 'single' },
  options: { type: [String], default: [] },
  correct: { type: [Number], default: [] },
  modelAnswer: { type: String, default: '', maxlength: 2000 },
  marks: { type: Number, default: 1, min: 0, max: 100 },
  negativeMarks: { type: Number, default: 0, min: 0, max: 100 },
  explanation: { type: String, default: '', maxlength: 1000 }
});

const questionBankSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    questions: { type: [bankQuestionSchema], default: [] }
  },
  { timestamps: true }
);

export default mongoose.model('QuestionBank', questionBankSchema);
