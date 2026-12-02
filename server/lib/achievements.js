import mongoose from 'mongoose';
import LessonProgress from '../models/LessonProgress.js';
import AssessmentAttempt from '../models/AssessmentAttempt.js';
import Assessment from '../models/Assessment.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import Achievement from '../models/Achievement.js';
import { notifyUser } from './notify.js';

// Every achievement is defined by a rule over records the server owns, never by
// anything the browser claims. The unique (user, key) index prevents duplicates.
export const CATALOG = [
  { key: 'first_lesson', title: 'First Steps', description: 'Complete your first lesson.', xp: 20 },
  { key: 'five_lessons', title: 'Building Momentum', description: 'Complete five lessons.', xp: 50 },
  { key: 'first_assessment', title: 'Tested', description: 'Submit your first assessment.', xp: 30 },
  { key: 'first_assignment', title: 'Handed In', description: 'Submit your first assignment.', xp: 30 },
  { key: 'seven_day_streak', title: 'Seven Days Running', description: 'Study on seven days in a row.', xp: 100 },
  { key: 'first_course', title: 'Course Complete', description: 'Finish every lesson in a course.', xp: 150 },
  { key: 'perfect_score', title: 'Flawless', description: 'Score full marks on an assessment.', xp: 80 }
];

const dayKey = date => new Date(date).toISOString().slice(0, 10);

/** Consecutive study days ending today or yesterday, from lesson and attempt records. */
export function streakFrom(dates) {
  const days = [...new Set(dates.filter(Boolean).map(dayKey))].sort().reverse();
  if (!days.length) return 0;
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  if (days[0] !== today && days[0] !== yesterday) return 0;

  let streak = 1;
  for (let index = 1; index < days.length; index += 1) {
    const gap = (new Date(days[index - 1]) - new Date(days[index])) / 86400000;
    if (gap !== 1) break;
    streak += 1;
  }
  return streak;
}

export async function studyDates(studentId) {
  const [lessons, attempts] = await Promise.all([
    LessonProgress.find({ student: studentId, completed: true }).select('completedAt').lean(),
    AssessmentAttempt.find({ student: studentId, submittedAt: { $ne: null } }).select('submittedAt').lean()
  ]);
  return [
    ...lessons.map(row => row.completedAt),
    ...attempts.map(row => row.submittedAt)
  ].filter(Boolean);
}

/** Award every achievement the records now justify. Returns the new keys only. */
export async function awardAchievements(studentId) {
  const [completedLessons, attempts, enrollments, dates] = await Promise.all([
    LessonProgress.countDocuments({ student: studentId, completed: true }),
    AssessmentAttempt.find({ student: studentId, submittedAt: { $ne: null } })
      .select('marks maxMarks assessment')
      .lean(),
    Enrollment.find({ student: studentId }).select('course').lean(),
    studyDates(studentId)
  ]);

  const earned = new Set();
  if (completedLessons >= 1) earned.add('first_lesson');
  if (completedLessons >= 5) earned.add('five_lessons');
  if (attempts.length >= 1) earned.add('first_assessment');
  if (streakFrom(dates) >= 7) earned.add('seven_day_streak');
  if (attempts.some(row => row.maxMarks > 0 && row.marks === row.maxMarks)) earned.add('perfect_score');

  if (attempts.length) {
    const kinds = await Assessment.find({ _id: { $in: attempts.map(row => row.assessment) } })
      .select('kind')
      .lean();
    if (kinds.some(row => row.kind === 'assignment')) earned.add('first_assignment');
  }

  if (enrollments.length) {
    const courses = await Course.find({ _id: { $in: enrollments.map(row => row.course) } })
      .select('sections')
      .lean();
    const completedByCourse = await LessonProgress.aggregate([
      { $match: { student: new mongoose.Types.ObjectId(String(studentId)), completed: true } },
      { $group: { _id: '$course', count: { $sum: 1 } } }
    ]);
    const counts = new Map(completedByCourse.map(row => [String(row._id), row.count]));
    const finished = courses.some(course => {
      const total = (course.sections || []).reduce(
        (sum, section) => sum + (section.lessons || []).length,
        0
      );
      return total > 0 && (counts.get(String(course._id)) || 0) >= total;
    });
    if (finished) earned.add('first_course');
  }

  const existing = new Set(
    (await Achievement.find({ user: studentId }).select('key').lean()).map(row => row.key)
  );
  const fresh = [...earned].filter(key => !existing.has(key));

  for (const key of fresh) {
    const entry = CATALOG.find(item => item.key === key);
    try {
      await Achievement.create({ user: studentId, ...entry });
      await notifyUser(studentId, {
        type: 'achievement',
        title: `Achievement unlocked: ${entry.title}`,
        body: entry.description,
        link: '/student/achievements'
      });
    } catch {
      // A concurrent request already inserted it; the unique index did its job.
    }
  }
  return fresh;
}

export async function achievementBoard(studentId) {
  await awardAchievements(studentId);
  const rows = await Achievement.find({ user: studentId }).lean();
  const byKey = new Map(rows.map(row => [row.key, row]));
  return CATALOG.map(item => ({
    ...item,
    earned: byKey.has(item.key),
    earnedAt: byKey.get(item.key)?.earnedAt || null
  }));
}
