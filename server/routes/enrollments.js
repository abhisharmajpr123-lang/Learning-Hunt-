import { Router } from 'express';
import mongoose from 'mongoose';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { courseCard, progressFor } from '../lib/analytics.js';
import { notifyUser } from '../lib/notify.js';

// Mounted at /api/enrollments — a student's own course memberships.
const router = Router();

const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const NOT_FOUND = { success: false, message: 'Course not found.' };
const NOT_PUBLISHED = { success: false, message: 'This course is not open for enrolment yet.' };

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', run(async (req, res) => {
  const rows = await Enrollment.find({ student: req.user.id }).populate('course').sort({ updatedAt: -1 }).lean();
  const courses = [];
  for (const row of rows) {
    if (!row.course) continue;
    const card = courseCard(row.course);
    const progress = await progressFor(row.course, req.user.id);
    courses.push({
      ...card,
      enrolledAt: row.createdAt,
      completedLessons: progress.completedLessons,
      percent: progress.percent,
      nextLesson: progress.nextLesson
    });
  }
  return res.status(200).json({ success: true, count: courses.length, courses });
}));

router.post('/:courseId', requireRole('student'), run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.courseId)) return res.status(404).json(NOT_FOUND);
  const course = await Course.findById(req.params.courseId);
  if (!course) return res.status(404).json(NOT_FOUND);
  if (!course.published) return res.status(409).json(NOT_PUBLISHED);

  const existing = await Enrollment.findOne({ student: req.user.id, course: course.id }).lean();
  if (existing) {
    return res.status(200).json({
      success: true,
      message: 'You are already enrolled in this course.',
      courseId: String(course.id)
    });
  }

  await Enrollment.create({ student: req.user.id, course: course.id });
  await notifyUser(req.user.id, {
    type: 'course',
    title: `Enrolled in ${course.title}`,
    body: 'Your lessons are ready. Pick up where you left off any time.',
    link: `/student/courses/${course.id}`
  });
  return res.status(201).json({
    success: true,
    message: `Enrolled in ${course.title}.`,
    courseId: String(course.id)
  });
}));

router.delete('/:courseId', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.courseId)) return res.status(404).json(NOT_FOUND);
  const result = await Enrollment.deleteOne({ student: req.user.id, course: req.params.courseId });
  if (!result.deletedCount) return res.status(404).json({ success: false, message: 'You are not enrolled in this course.' });
  return res.status(204).end();
}));

export default router;
