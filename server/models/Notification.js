import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['announcement', 'assessment', 'feedback', 'result', 'course', 'achievement'],
      default: 'course'
    },
    title: { type: String, required: true, maxlength: 140 },
    body: { type: String, default: '', maxlength: 1000 },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false }
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, read: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
