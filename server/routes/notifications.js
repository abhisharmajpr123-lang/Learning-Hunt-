import { Router } from 'express';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import Notification from '../models/Notification.js';
import Announcement from '../models/Announcement.js';
import { requireAuth } from '../middleware/auth.js';
import { canManageCourse, findCourse } from '../lib/access.js';
import { notifyCourse } from '../lib/notify.js';

// Mounted at /api/notifications — the inbox plus course announcements.
const router = Router();
const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const NOT_FOUND = { success: false, message: 'Course not found.' };

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', run(async (req, res) => {
  const rows = await Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(100).lean();
  return res.status(200).json({
    success: true,
    unread: rows.filter(row => !row.read).length,
    notifications: rows.map(row => ({
      id: String(row._id),
      type: row.type,
      title: row.title,
      body: row.body,
      link: row.link,
      read: row.read,
      createdAt: row.createdAt
    }))
  });
}));

router.patch('/:id/read', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Notification not found.' });
  const row = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { $set: { read: true } },
    { new: true }
  );
  if (!row) return res.status(404).json({ success: false, message: 'Notification not found.' });
  return res.status(200).json({ success: true, message: 'Notification read.' });
}));

router.post('/read-all', run(async (req, res) => {
  await Notification.updateMany({ user: req.user.id, read: false }, { $set: { read: true } });
  return res.status(200).json({ success: true, message: 'Inbox cleared.' });
}));

router.get('/announcements', run(async (req, res) => {
  const filter = {};
  if (req.query.course && mongoose.isValidObjectId(req.query.course)) filter.course = req.query.course;
  const rows = await Announcement.find(filter).sort({ createdAt: -1 }).limit(50).lean();
  return res.status(200).json({
    success: true,
    announcements: rows.map(row => ({
      id: String(row._id),
      courseId: String(row.course),
      title: row.title,
      body: row.body,
      createdAt: row.createdAt
    }))
  });
}));

router.post('/announcements', run(async (req, res) => {
  const course = await findCourse(req.body?.courseId);
  if (!course) return res.status(404).json(NOT_FOUND);
  if (!canManageCourse(course, req.user)) return res.status(403).json({ success: false, message: 'Only the course teacher can post announcements.' });

  const title = text(req.body?.title, 140);
  const body = text(req.body?.body, 3000);
  if (title.length < 2 || body.length < 2) {
    return res.status(400).json({ success: false, message: 'An announcement needs a title and a message.' });
  }
  const announcement = await Announcement.create({ course: course.id, teacher: req.user.id, title, body });
  const sent = await notifyCourse(course.id, {
    type: 'announcement',
    title: `${course.title}: ${title}`,
    body,
    link: `/student/courses/${course.id}`
  });
  return res.status(201).json({
    success: true,
    message: `Announcement posted to ${sent} enrolled student${sent === 1 ? '' : 's'}.`,
    announcement: { id: String(announcement.id), courseId: String(course.id), title, body }
  });
}));

export default router;
