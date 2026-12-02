import Notification from '../models/Notification.js';
import Enrollment from '../models/Enrollment.js';

/** One notification for one account. Failures never break the action that caused them. */
export async function notifyUser(userId, { type = 'course', title, body = '', link = '' }) {
  try {
    await Notification.create({ user: userId, type, title, body, link });
  } catch {
    // A notification is a courtesy; the marking, publication or enrolment already ran.
  }
}

/** Notify every enrolled student of a course. Returns how many were notified. */
export async function notifyCourse(courseId, payload) {
  const students = await Enrollment.find({ course: courseId }).select('student').lean();
  await Promise.all(students.map(row => notifyUser(row.student, payload)));
  return students.length;
}
