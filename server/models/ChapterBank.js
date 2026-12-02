import mongoose from 'mongoose';

// One watched chapter's quiz questions and assignment, written together and stored so
// the chapter is only ever asked about once — across restarts and students too.
const chapterBankSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    subject: { type: String, default: '' },
    topic: { type: String, default: '' },
    lessonTitle: { type: String, default: '' },
    questions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    assignment: { type: mongoose.Schema.Types.Mixed, default: null },
    source: { type: String, default: '' }
  },
  { timestamps: true }
);

export default mongoose.model('ChapterBank', chapterBankSchema);
