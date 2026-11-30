const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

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

  // Catalogue reads take the query parameters the API already supports.
  subjects: (params, token) => request(`/api/subjects${queryString(params)}`, { token }),
  subject: (id, token) => request(`/api/subjects/${id}`, { token }),
  createSubject: (body, token) => request('/api/subjects', { method: 'POST', body, token }),
  subjectCourses: (id, params, token) => request(`/api/subjects/${id}/courses${queryString(params)}`, { token }),
  courses: (params, token) => request(`/api/courses${queryString(params)}`, { token }),
  course: (id, token) => request(`/api/courses/${id}`, { token }),

  // Enrolment is student-only on the server; the token decides who it belongs to.
  enrollments: token => request('/api/enrollments/mine', { token }),
  enroll: (courseId, token) => request(`/api/courses/${courseId}/enroll`, { method: 'POST', token }),
  unenroll: (courseId, token) => request(`/api/courses/${courseId}/enroll`, { method: 'DELETE', token }),

  // CBSE curriculum: classes 9-12, JEE and NEET, plus their syllabi.
  curriculum: token => request('/api/curriculum', { token }),
  track: (trackId, token) => request(`/api/curriculum/${trackId}`, { token }),
  syllabus: (trackId, subjectId, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}`, { token }),
  unit: (trackId, subjectId, unitIndex, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/units/${unitIndex}`, { token }),
  unitVideos: (trackId, subjectId, unitIndex, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/units/${unitIndex}/videos`, { token }),
  enrolSubject: (trackId, subjectId, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/enrol`, { method: 'POST', token }),
  unenrolSubject: (trackId, subjectId, token) =>
    request(`/api/curriculum/${trackId}/${subjectId}/enrol`, { method: 'DELETE', token }),

  // Questions written for one watched chapter, fetched from the internet by the server.
  // The video title is a hint: it names the chapter when the watch row does not.
  quiz: (subject, topic, videoTitle, token) =>
    request(
      `/api/quizzes?subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(
        topic
      )}&video=${encodeURIComponent(videoTitle || '')}`,
      { token }
    ),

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
  saveStudy: (body, token) => request('/api/study', { method: 'PUT', body, token })
};

export { API_URL };
