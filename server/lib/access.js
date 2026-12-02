import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';

export const NOT_FOUND = { success: false, message: 'Course not found.' };
export const FORBIDDEN = { success: false, message: 'You do not have access to this course.' };

export function canManageCourse(course, user) {
  return user.role === 'developer' || String(course.teacher) === String(user.id);
}

export async function isEnrolled(studentId, courseId) {
  return Boolean(await Enrollment.exists({ student: studentId, course: courseId }));
}

/** The course, or null when the id is malformed or unknown. */
export async function findCourse(courseId) {
  if (!mongoose.isValidObjectId(courseId)) return null;
  return Course.findById(courseId);
}

/**
 * Express middleware for course-scoped routes. A teacher owns the course, a developer
 * can open any course, and a student needs an enrolment row. Published courses can be
 * previewed before enrolling.
 */
export function loadCourse({ allowPreview = false, managersOnly = false } = {}) {
  return async function courseAccess(req, res, next) {
    try {
      const course = await findCourse(req.params.courseId || req.params.id);
      if (!course) return res.status(404).json(NOT_FOUND);
      req.course = course;

      if (canManageCourse(course, req.user)) return next();
      if (managersOnly) return res.status(403).json(FORBIDDEN);
      if (allowPreview && course.published) return next();
      if (await isEnrolled(req.user.id, course.id)) return next();
      return res.status(403).json(FORBIDDEN);
    } catch (error) {
      return next(error);
    }
  };
}
