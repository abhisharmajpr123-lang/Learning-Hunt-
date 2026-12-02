// Production requests go to the same origin and are proxied to the API by the
// hosting worker, so the frontend never needs CORS. Development still talks to
// the local Express server directly.
const API_URL = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '' : 'http://localhost:4000')
).replace(/\/+$/, '');

// A signed-in request that comes back 401 means the stored token is dead (expired or
// replaced). The auth provider listens for this and returns the app to sign-in instead
// of letting each page show "A valid Bearer token is required."
export const SESSION_EXPIRED = 'learnhunt:session-expired';

export class ApiError extends Error {
  constructor(message, { status = 0, errors = [] } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

/** Turn a params object into a query string, skipping empty values. */
function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(
      `Cannot reach the Learn Hunt API at ${API_URL}. Start it with "npm run server".`
    );
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    // Rejected credentials end the session; a failed login sends no token and is not one.
    if (token && response.status === 401) {
      window.dispatchEvent(new Event(SESSION_EXPIRED));
    }
    throw new ApiError(payload?.message || `Request failed with status ${response.status}.`, {
      status: response.status,
      errors: Array.isArray(payload?.errors) ? payload.errors : []
    });
  }

  return payload;
}

export const api = {
  signup: body => request('/api/auth/signup', { method: 'POST', body }),
  login: body => request('/api/auth/login', { method: 'POST', body }),
  me: token => request('/api/auth/me', { token }),
  updateProfile: (body, token) => request('/api/auth/me', { method: 'PATCH', body, token }),
  changePassword: (body, token) => request('/api/auth/password', { method: 'PATCH', body, token }),

  // Catalogue reads take the query parameters the API already supports.
  subjects: (params, token) => request(`/api/subjects${queryString(params)}`, { token }),
  subject: (id, token) => request(`/api/subjects/${id}`, { token }),
  createSubject: (body, token) => request('/api/subjects', { method: 'POST', body, token }),
  subjectCourses: (id, params, token) => request(`/api/subjects/${id}/courses${queryString(params)}`, { token }),
  courses: (params, token) => request(`/api/courses${queryString(params)}`, { token }),
  course: (id, token) => request(`/api/courses/${id}`, { token }),

  // CBSE curriculum: classes 9-12, JEE and NEET, plus their syllabi.
  curriculum: token => request('/api/curriculum', { token }),
  track: (trackId, token) => request(`/api/curriculum/${trackId}`, { token }),
  syllabus: (trackId, subjectId, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}`, { token }),
  unit: (trackId, subjectId, unitIndex, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/units/${unitIndex}`, { token }),
  unitVideos: (trackId, subjectId, unitIndex, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/units/${unitIndex}/videos`, { token }),
  // Questions written for one watched chapter, fetched from the internet by the server.
  // The video title is a hint: it names the chapter when the watch row does not.
  quiz: (subject, topic, videoTitle, token) =>
    request(
      `/api/quizzes?subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(
        topic
      )}&video=${encodeURIComponent(videoTitle || '')}`,
      { token }
    ),

  // Start writing a chapter's quiz and assignment when its video opens, so the pages
  // that need them later do not wait for the model.
  warmChapter: (body, token) =>
    request('/api/quizzes/warm', { method: 'POST', body, token }),

  // A reading and task written for one watched chapter.
  assignment: (subject, topic, videoTitle, token) =>
    request(
      `/api/assignments?subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(
        topic
      )}&video=${encodeURIComponent(videoTitle || '')}`,
      { token }
    ),
  // The marks already given for that chapter's assignment, if it was submitted.
  assignmentSubmission: (subject, topic, token) =>
    request(`/api/assignments/submission${queryString({ subject, topic })}`, { token }),
  // Submit an answer and receive its marks.
  submitAssignment: (body, token) =>
    request('/api/assignments/submit', { method: 'POST', body, token }),

  // The study setup saved on the signed-in account (selected subjects and classes).
  study: token => request('/api/study', { token }),
  saveStudy: (body, token) => request('/api/study', { method: 'PUT', body, token }),
  resetStudy: token => request('/api/study', { method: 'DELETE', token }),

  // Enrolment
  enrollments: token => request('/api/enrollments', { token }),
  enroll: (courseId, token) => request(`/api/enrollments/${courseId}`, { method: 'POST', token }),
  leaveCourse: (courseId, token) => request(`/api/enrollments/${courseId}`, { method: 'DELETE', token }),

  // Lesson progress
  courseProgress: (courseId, token) => request(`/api/progress/${courseId}`, { token }),
  saveLessonProgress: (courseId, lessonId, body, token) =>
    request(`/api/progress/${courseId}/lessons/${lessonId}`, { method: 'PUT', body, token }),
  continueLearning: token => request('/api/progress', { token }),

  // Course authoring
  createCourse: (body, token) => request(`/api/subjects/${body.subject}/courses`, { method: 'POST', body: { title: body.title, description: body.description, level: body.level, published: body.published, cover: body.cover }, token }),
  updateCourse: (id, body, token) => request(`/api/courses/${id}`, { method: 'PATCH', body, token }),
  deleteCourse: (id, token) => request(`/api/courses/${id}`, { method: 'DELETE', token }),
  addSection: (courseId, body, token) => request(`/api/courses/${courseId}/sections`, { method: 'POST', body, token }),
  addLesson: (courseId, sectionId, body, token) => request(`/api/courses/${courseId}/sections/${sectionId}/lessons`, { method: 'POST', body, token }),
  deleteSection: (courseId, sectionId, token) => request(`/api/courses/${courseId}/sections/${sectionId}`, { method: 'DELETE', token }),
  deleteLesson: (courseId, sectionId, lessonId, token) => request(`/api/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}`, { method: 'DELETE', token }),

  // Assessments
  assessments: (params, token) => request(`/api/assessments${queryString(params)}`, { token }),
  assessment: (id, token) => request(`/api/assessments/${id}`, { token }),
  createAssessment: (body, token) => request('/api/assessments', { method: 'POST', body, token }),
  updateAssessment: (id, body, token) => request(`/api/assessments/${id}`, { method: 'PATCH', body, token }),
  deleteAssessment: (id, token) => request(`/api/assessments/${id}`, { method: 'DELETE', token }),
  startAttempt: (id, token) => request(`/api/assessments/${id}/attempts`, { method: 'POST', token }),
  attempt: (id, attemptId, token) => request(`/api/assessments/${id}/attempts/${attemptId}`, { token }),
  saveAttempt: (id, attemptId, body, token) =>
    request(`/api/assessments/${id}/attempts/${attemptId}`, { method: 'PUT', body, token }),
  submitAttempt: (id, attemptId, body, token) =>
    request(`/api/assessments/${id}/attempts/${attemptId}/submit`, { method: 'POST', body, token }),
  assessmentAttempts: (id, token) => request(`/api/assessments/${id}/attempts`, { token }),
  reviewAttempt: (id, attemptId, body, token) =>
    request(`/api/assessments/${id}/attempts/${attemptId}/review`, { method: 'PATCH', body, token }),
  submissions: (params, token) => request(`/api/assessments/submissions${queryString(params)}`, { token }),
  questionBanks: (params, token) => request(`/api/assessments/banks${queryString(params)}`, { token }),
  createQuestionBank: (body, token) => request('/api/assessments/banks', { method: 'POST', body, token }),

  // Notifications
  notifications: token => request('/api/notifications', { token }),
  readNotification: (id, token) => request(`/api/notifications/${id}/read`, { method: 'PATCH', token }),
  readAllNotifications: token => request('/api/notifications/read-all', { method: 'POST', token }),
  announcements: (params, token) => request(`/api/notifications/announcements${queryString(params)}`, { token }),
  postAnnouncement: (body, token) => request('/api/notifications/announcements', { method: 'POST', body, token }),

  // Flashcards
  flashcards: (params, token) => request(`/api/flashcards${queryString(params)}`, { token }),
  flashcardDecks: token => request('/api/flashcards/decks', { token }),
  createFlashcard: (body, token) => request('/api/flashcards', { method: 'POST', body, token }),
  updateFlashcard: (id, body, token) => request(`/api/flashcards/${id}`, { method: 'PATCH', body, token }),
  deleteFlashcard: (id, token) => request(`/api/flashcards/${id}`, { method: 'DELETE', token }),
  reviewFlashcard: (id, rating, token) =>
    request(`/api/flashcards/${id}/review`, { method: 'POST', body: { rating }, token }),

  // Achievements & analytics
  achievements: token => request('/api/achievements', { token }),
  studentAnalytics: token => request('/api/analytics/student', { token }),
  courseAnalytics: (courseId, token) => request(`/api/analytics/course/${courseId}`, { token }),
  platformStats: token => request('/api/analytics/platform', { token }),

  // Admin
  adminUsers: token => request('/api/admin/users', { token }),
  updateUserRole: (id, role, token) =>
    request(`/api/admin/users/${id}/role`, { method: 'PATCH', body: { role }, token })
};

export { API_URL };
