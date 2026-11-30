import mongoose from 'mongoose';

// One submitted assignment answer, kept per student so marks survive signing out. The
// chapter key is lowercased so the same lesson finds its submission again.
const submissionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    topicKey: { type: String, required: true, index: true },
    subject: { type: String, default: '' },
    topic: { type: String, default: '' },
    lessonTitle: { type: String, default: '' },
    assignmentTitle: { type: String, default: '' },
    answer: { type: String, required: true },
    marks: { type: Number, required: true },
    outOf: { type: Number, required: true },
    feedback: { type: String, default: '' }
  },
  { timestamps: true }
);

submissionSchema.index({ student: 1, topicKey: 1, createdAt: -1 });

export default mongoose.model('Submission', submissionSchema);
