import { Router } from 'express';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Subject from '../models/Subject.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { canManageCourse, findCourse } from '../lib/access.js';
import { studentDashboard, courseAnalytics, platformStats } from '../lib/analytics.js';
import Achievement from '../models/Achievement.js';

// Mounted at /api/analytics — real counts from MongoDB.
const router = Router();
const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const FORBIDDEN = { success: false, message: 'You cannot view these analytics.' };

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/student', run(async (req, res) => {
  const dashboard = await studentDashboard(req.user.id);
  return res.status(200).json({ success: true, dashboard });
}));

router.get('/course/:courseId', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.courseId)) {
    return res.status(404).json({ success: false, message: 'Course not found.' });
  }
  const course = await findCourse(req.params.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found.' });
  if (!canManageCourse(course, req.user) && req.user.role !== 'developer') {
    return res.status(403).json(FORBIDDEN);
  }
  const analytics = await courseAnalytics(course);
  return res.status(200).json({ success: true, analytics });
}));

router.get('/platform', run(async (req, res) => {
  if (req.user.role !== 'developer') return res.status(403).json(FORBIDDEN);
  const stats = await platformStats();
  return res.status(200).json({ success: true, stats });
}));

router.get('/achievements', run(async (req, res) => {
  const count = await Achievement.countDocuments({});
  return res.status(200).json({ success: true, total: count });
}));

export default router;
