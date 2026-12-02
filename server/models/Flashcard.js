import mongoose from 'mongoose';

// A revision card with its own spaced-repetition state. The schedule is a small
// deterministic algorithm: easy doubles the gap, medium grows it, hard resets it.
const reviewSchema = new mongoose.Schema(
  {
    rating: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    reviewedAt: { type: Date, default: Date.now },
    intervalDays: { type: Number, default: 1 }
  },
  { _id: false }
);

const flashcardSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deck: { type: String, required: true, trim: true, maxlength: 80 },
    subject: { type: String, default: '', trim: true, maxlength: 80 },
    chapter: { type: String, default: '', trim: true, maxlength: 120 },
    front: { type: String, required: true, trim: true, maxlength: 500 },
    back: { type: String, required: true, trim: true, maxlength: 2000 },
    shared: { type: Boolean, default: false },
    intervalDays: { type: Number, default: 0, min: 0 },
    ease: { type: Number, default: 2.5, min: 1.3, max: 3 },
    reviews: { type: [reviewSchema], default: [] },
    dueAt: { type: Date, default: Date.now },
    lastReviewedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

flashcardSchema.index({ owner: 1, dueAt: 1 });
flashcardSchema.index({ shared: 1, subject: 1 });

export default mongoose.model('Flashcard', flashcardSchema);
