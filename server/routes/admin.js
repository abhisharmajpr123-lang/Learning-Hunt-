import { Router } from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

// Mounted at /api/admin — developer-only user and role administration.
const router = Router();
const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const ROLES = new Set(['student', 'teacher', 'developer']);
const NOT_FOUND = { success: false, message: 'User not found.' };

router.use(requireAuth);
router.use(requireRole('developer'));
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/users', run(async (req, res) => {
  const users = await User.find({}).select('name email role createdAt').sort({ createdAt: -1 }).limit(200).lean();
  return res.status(200).json({
    success: true,
    users: users.map(user => ({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    }))
  });
}));

router.patch('/users/:id/role', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND);
  const role = String(req.body?.role || '');
  if (!ROLES.has(role)) return res.status(400).json({ success: false, message: 'Role must be student, teacher or developer.' });
  if (String(req.params.id) === String(req.user.id)) {
    return res.status(400).json({ success: false, message: 'You cannot change your own role.' });
  }
  const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
  if (!user) return res.status(404).json(NOT_FOUND);
  return res.status(200).json({
    success: true,
    message: `${user.name} is now a ${role}.`,
    user: { id: String(user.id), name: user.name, email: user.email, role: user.role }
  });
}));

export default router;
