import mongoose from 'mongoose';

// An achievement awarded by the server. The unique key index is what stops the same
// reward being given twice.
const achievementSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    key: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    xp: { type: Number, default: 0 },
    earnedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

achievementSchema.index({ user: 1, key: 1 }, { unique: true });

export default mongoose.model('Achievement', achievementSchema);
