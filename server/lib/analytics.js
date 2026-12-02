import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import LessonProgress from '../models/LessonProgress.js';
import Assessment from '../models/Assessment.js';
import AssessmentAttempt from '../models/AssessmentAttempt.js';
import Achievement from '../models/Achievement.js';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import { streakFrom, studyDates } from './achievements.js';

// All figures here are counted from MongoDB records. Nothing is estimated in the
// browser, and an account with no records gets zeros rather than sample activity.

export const lessonTotal = course =>
  (course.sections || []).reduce((sum, section) => sum + (section.lessons || []).length, 0);

export const lessonList = course => {
  const rows = [];
  (course.sections || []).forEach((section, sectionIndex) => {
    (section.lessons || []).forEach((lesson, lessonIndex) => {
      rows.push({
        id: String(lesson.id),
        title: lesson.title,
        content: lesson.content,
        videoId: lesson.videoId,
        durationMinutes: lesson.durationMinutes,
        sectionIndex,
        lessonIndex,
        sectionTitle: section.title,
        courseNumber: rows.length + 1
      });
    });
  });
  return rows;
};

export function courseCard(course, subjectName = '') {
  const total = lessonTotal(course);
  return {
    id: String(course.id),
    title: course.title,
    description: course.description,
    level: course.level,
    cover: course.cover,
    published: course.published,
    subject: String(course.subject),
    subjectName,
    teacher: String(course.teacher),
    lessonCount: total,
    sectionCount: (course.sections || []).length,
    totalDurationMinutes: lessonList(course).reduce((sum, lesson) => sum + (lesson.durationMinutes || 0), 0),
    updatedAt: course.updatedAt
  };
}

export async function pathFor(course) {
  const [enrollment, progress] = await Promise.all([
    Enrollment.findOne({ student: course.student, course: course.course }).lean(),
    LessonProgress.find({ student: course.student, course: course.course }).lean()
  ]);
  return { enrollment, progress };
}

/** Completed / total lessons for one student in one course. */
export async function progressFor(course, studentId) {
  const lessons = lessonList(course);
  const rows = await LessonProgress.find({ student: studentId, course: course.id }).lean();
  const byLesson = new Map(rows.map(row => [String(row.lesson), row]));
  const completed = lessons.filter(lesson => byLesson.get(lesson.id)?.completed).length;
  const next =
    lessons.find(lesson => !byLesson.get(lesson.id)?.completed) ||
    lessons.find(lesson => byLesson.get(lesson.id) && !byLesson.get(lesson.id).completed) ||
    null;
  return {
    totalLessons: lessons.length,
    completedLessons: completed,
    percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
    lessonProgress: lessons.map(lesson => {
      const row = byLesson.get(lesson.id);
      return {
        ...lesson,
        positionSeconds: row?.positionSeconds || 0,
        watchedSeconds: row?.watchedSeconds || 0,
        completed: Boolean(row?.completed),
        lastWatchedAt: row?.lastWatchedAt || null
      };
    }),
    nextLesson: next || lessons[0] || null
  };
}

/** The student's home figures: real counts, real marks, real minutes. */
export async function studentDashboard(studentId) {
  const enrollments = await Enrollment.find({ student: studentId }).populate('course').lean();
  const courses = enrollments.map(row => row.course).filter(Boolean);

  const [progressRows, attempts, achievements, dates, assessments] = await Promise.all([
    LessonProgress.find({ student: studentId }).lean(),
    AssessmentAttempt.find({ student: studentId, submittedAt: { $ne: null } })
      .populate('assessment', 'title kind maxMarks course')
      .lean(),
    Achievement.find({ user: studentId }).lean(),
    studyDates(studentId),
    Assessment.find({
      course: { $in: courses.map(course => course._id) },
      published: true,
      kind: { $in: ['quiz', 'test'] }
    })
      .select('title kind dueAt course maxMarks')
      .lean()
  ]);

  const assessmentsById = new Map(assessments.map(row => [String(row._id), row]));
  const openAssessments = [];
  for (const assessment of assessments) {
    const used = attempts.filter(row => String(row.assessment?._id) === String(assessment._id)).length;
    if (used === 0) openAssessments.push({ ...assessment, id: String(assessment._id), course: String(assessment.course) });
  }

  const perCourse = [];
  for (const course of courses) {
    const total = lessonTotal(course);
    const completed = progressRows.filter(
      row => String(row.course) === String(course._id) && row.completed
    ).length;
    const courseAttempts = attempts.filter(row => String(row.assessment?.course) === String(course._id));
    const scored = courseAttempts.filter(row => row.marks !== null && row.maxMarks > 0);
    perCourse.push({
      courseId: String(course._id),
      title: course.title,
      cover: course.cover,
      totalLessons: total,
      completedLessons: completed,
      percent: total ? Math.round((completed / total) * 100) : 0,
      averagePercent: scored.length
        ? Math.round(scored.reduce((sum, row) => sum + (row.marks / row.maxMarks) * 100, 0) / scored.length)
        : null,
      lastWatchedAt: progressRows
        .filter(row => String(row.course) === String(course._id))
        .map(row => row.lastWatchedAt)
        .sort()
        .reverse()[0] || null
    });
  }

  const week = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(Date.now() - offset * 86400000);
    const key = date.toISOString().slice(0, 10);
    week.push({
      date: key,
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      lessons: progressRows.filter(row => row.completedAt && row.completedAt.toISOString().slice(0, 10) === key).length,
      assessments: attempts.filter(row => row.submittedAt && row.submittedAt.toISOString().slice(0, 10) === key).length
    });
  }

  const scored = attempts.filter(row => row.marks !== null && row.maxMarks > 0);
  const subjectPerformance = new Map();
  for (const row of scored) {
    const courseId = String(row.assessment?.course);
    const course = courses.find(item => String(item._id) === courseId);
    const key = course?.subject ? String(course.subject) : courseId;
    const entry = subjectPerformance.get(key) || { subject: course?.title || 'Course', obtained: 0, outOf: 0, attempts: 0 };
    entry.obtained += row.marks;
    entry.outOf += row.maxMarks;
    entry.attempts += 1;
    subjectPerformance.set(key, entry);
  }

  return {
    courses: perCourse,
    totals: {
      enrolledCourses: courses.length,
      lessonsCompleted: progressRows.filter(row => row.completed).length,
      lessonsStarted: progressRows.length,
      timeSpentMinutes: Math.round(progressRows.reduce((sum, row) => sum + (row.watchedSeconds || 0), 0) / 60),
      assessmentsTaken: attempts.length,
      averagePercent: scored.length
        ? Math.round(scored.reduce((sum, row) => sum + (row.marks / row.maxMarks) * 100, 0) / scored.length)
        : null,
      xp:
        progressRows.filter(row => row.completed).length * 20 +
        attempts.length * 30 +
        achievements.reduce((sum, row) => sum + (row.xp || 0), 0),
      streak: streakFrom(dates),
      achievements: achievements.length,
      flashDue: 0
    },
    week,
    subjectPerformance: [...subjectPerformance.values()].map(entry => ({
      subject: entry.subject,
      percent: entry.outOf ? Math.round((entry.obtained / entry.outOf) * 100) : 0,
      attempts: entry.attempts
    })),
    upcoming: openAssessments.filter(row => assessmentsById.has(String(row.id))).slice(0, 5),
    recentAttempts: attempts
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
      .slice(0, 5)
      .map(row => ({
        id: String(row._id),
        title: row.assessment?.title || 'Assessment',
        kind: row.assessment?.kind || 'quiz',
        marks: row.marks,
        maxMarks: row.maxMarks,
        status: row.status,
        submittedAt: row.submittedAt
      }))
  };
}

/** A teacher's view of one course, limited to their own students' real records. */
export async function courseAnalytics(course) {
  const lessons = lessonList(course);
  const enrollments = await Enrollment.find({ course: course.id }).populate('student', 'name email').lean();
  const studentIds = enrollments.map(row => row.student?._id).filter(Boolean);

  const [progress, attempts, pending] = await Promise.all([
    LessonProgress.find({ course: course.id, student: { $in: studentIds } }).lean(),
    AssessmentAttempt.find({ course: course.id, student: { $in: studentIds }, submittedAt: { $ne: null } })
      .lean(),
    AssessmentAttempt.countDocuments({ course: course.id, status: 'pending_review' })
  ]);

  const rows = enrollments.map(row => {
    const own = progress.filter(item => String(item.student) === String(row.student?._id));
    const completed = own.filter(item => item.completed).length;
    const scored = attempts.filter(
      item => String(item.student) === String(row.student?._id) && item.marks !== null && item.maxMarks > 0
    );
    return {
      id: String(row.student?._id || row._id),
      name: row.student?.name || 'Student',
      email: row.student?.email || '',
      enrolledAt: row.createdAt,
      completedLessons: completed,
      percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
      averagePercent: scored.length
        ? Math.round(scored.reduce((sum, item) => sum + (item.marks / item.maxMarks) * 100, 0) / scored.length)
        : null,
      assessmentsTaken: scored.length,
      timeSpentMinutes: Math.round(own.reduce((sum, item) => sum + (item.watchedSeconds || 0), 0) / 60)
    };
  });

  const completedPerStudent = rows.map(row => row.percent);
  return {
    courseId: String(course.id),
    title: course.title,
    published: course.published,
    lessonCount: lessons.length,
    students: rows,
    summary: {
      enrolled: rows.length,
      pendingReview: pending,
      averageCompletion: completedPerStudent.length
        ? Math.round(completedPerStudent.reduce((sum, value) => sum + value, 0) / completedPerStudent.length)
        : 0,
      averageScore: rows.filter(row => row.averagePercent !== null).length
        ? Math.round(
            rows.filter(row => row.averagePercent !== null).reduce((sum, row) => sum + row.averagePercent, 0) /
              rows.filter(row => row.averagePercent !== null).length
          )
        : null,
      lessonsCompleted: progress.filter(item => item.completed).length,
      timeSpentMinutes: Math.round(progress.reduce((sum, item) => sum + (item.watchedSeconds || 0), 0) / 60)
    }
  };
}

/** Developer overview, counted rather than copied from a mock table. */
export async function platformStats() {
  const [users, students, teachers, subjects, courses, published, enrollments, attempts, lessons] =
    await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'teacher' }),
      Subject.countDocuments({}),
      Course.countDocuments({}),
      Course.countDocuments({ published: true }),
      Enrollment.countDocuments({}),
      AssessmentAttempt.countDocuments({ submittedAt: { $ne: null } }),
      LessonProgress.countDocuments({ completed: true })
    ]);
  return { users, students, teachers, subjects, courses, publishedCourses: published, enrollments, attempts, completedLessons: lessons };
}
