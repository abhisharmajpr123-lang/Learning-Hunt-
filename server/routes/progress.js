import { Router } from 'express';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import LessonProgress from '../models/LessonProgress.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { loadCourse } from '../lib/access.js';
import { awardAchievements } from '../lib/achievements.js';
import { courseCard, lessonList, progressFor } from '../lib/analytics.js';
import { durationSecondsFor } from '../lib/video.js';

// Mounted at /api/progress — played lessons, resume positions and completion.
const router = Router();

const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const NOT_FOUND = { success: false, message: 'Lesson not found.' };
const number = value => (Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0);

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

/** One request per watched lesson: the server owns completion and the resume position. */
router.put('/:courseId/lessons/:lessonId', requireRole('student'), loadCourse(), run(async (req, res) => {
  const lesson = lessonList(req.course).find(item => item.id === req.params.lessonId);
  if (!lesson) return res.status(404).json(NOT_FOUND);

  const body = req.body || {};
  const duration = number(body.durationSeconds) || durationSecondsFor(lesson);
  const position = Math.min(number(body.positionSeconds), Math.max(duration, number(body.positionSeconds)));
  const watched = number(body.watchedSeconds);

  const existing = await LessonProgress.findOne({ student: req.user.id, lesson: lesson.id });
  const watchedToday = Math.max(existing?.watchedSeconds || 0, watched);
  const alreadyComplete = Boolean(existing?.completed);
  // Opening a video is not finishing it: nine tenths of it must have been seen.
  const reachedEnd =
    duration > 0 ? watchedToday >= duration * 0.9 || (position >= duration - 5 && watchedToday >= duration * 0.5) : false;
  const completed = alreadyComplete || reachedEnd;

  const row = await LessonProgress.findOneAndUpdate(
    { student: req.user.id, lesson: lesson.id },
    {
      $set: {
        student: req.user.id,
        course: req.course.id,
        sectionIndex: lesson.sectionIndex,
        lessonIndex: lesson.lessonIndex,
        positionSeconds: position,
        durationSeconds: duration,
        completed,
        completedAt: completed ? existing?.completedAt || new Date() : null,
        lastWatchedAt: new Date()
      },
      $max: { watchedSeconds: watchedToday }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  await Enrollment.updateOne(
    { student: req.user.id, course: req.course.id },
    { $set: { lastAccessedAt: new Date() } }
  );
  if (completed) await awardAchievements(req.user.id);
  const progress = await progressFor(req.course, req.user.id);

  return res.status(200).json({
    success: true,
    message: completed ? 'Lesson completed.' : 'Progress saved.',
    lesson: {
      id: lesson.id,
      positionSeconds: row.positionSeconds,
      watchedSeconds: row.watchedSeconds,
      completed: row.completed
    },
    progress: {
      completedLessons: progress.completedLessons,
      totalLessons: progress.totalLessons,
      percent: progress.percent,
      nextLesson: progress.nextLesson
    }
  });
}));

/** A lesson's saved position, so reopening a course can resume exactly. */
router.get('/:courseId', loadCourse(), run(async (req, res) => {
  const progress = await progressFor(req.course, req.user.id);
  return res.status(200).json({ success: true, ...progress });
}));

/** Continue Learning: lessons watched recently, newest first, with their course. */
router.get('/', requireRole('student'), run(async (req, res) => {
  const rows = await LessonProgress.find({ student: req.user.id })
    .sort({ lastWatchedAt: -1 })
    .limit(20)
    .lean();
  const courses = await Course.find({ _id: { $in: rows.map(row => row.course) } }).lean();
  const byId = new Map(courses.map(course => [String(course._id), course]));

  const items = rows.flatMap(row => {
    const course = byId.get(String(row.course));
    if (!course) return [];
    const lesson = lessonList(course).find(item => item.id === String(row.lesson));
    if (!lesson) return [];
    return [{
      courseId: String(course._id),
      courseTitle: course.title,
      cover: course.cover,
      lesson,
      positionSeconds: row.positionSeconds,
      watchedSeconds: row.watchedSeconds,
      completed: row.completed,
      lastWatchedAt: row.lastWatchedAt
    }];
  });

  return res.status(200).json({ success: true, items });
}));

/** Remove a lesson's saved progress, e.g. to restart a course. */
router.delete('/:courseId', loadCourse(), run(async (req, res) => {
  await LessonProgress.deleteMany({ student: req.user.id, course: req.course.id });
  return res.status(200).json({ success: true, message: 'Course progress cleared.', course: courseCard(req.course) });
}));

export default router;
