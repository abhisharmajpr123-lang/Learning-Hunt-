import { Router } from 'express';
import mongoose from 'mongoose';
import Assessment from '../models/Assessment.js';
import AssessmentAttempt from '../models/AssessmentAttempt.js';
import Enrollment from '../models/Enrollment.js';
import QuestionBank from '../models/QuestionBank.js';
import { requireAuth } from '../middleware/auth.js';
import { canManageCourse, findCourse, isEnrolled } from '../lib/access.js';
import { buildPaper, gradePaper } from '../lib/grading.js';
import { awardAchievements } from '../lib/achievements.js';
import { notifyCourse, notifyUser } from '../lib/notify.js';

// Mounted at /api/assessments — quizzes, tests and assignments written by teachers,
// sat by students and marked by the server.
const router = Router();

const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const NOT_FOUND = { success: false, message: 'Assessment not found.' };
const ATTEMPT_NOT_FOUND = { success: false, message: 'Attempt not found.' };
const FORBIDDEN = { success: false, message: 'Only the course teacher or a developer can change this assessment.' };
const KINDS = new Set(['quiz', 'test', 'assignment']);
const TYPES = new Set(['single', 'multiple', 'truefalse', 'short']);
const MAX_ATTACHMENT = 1.5 * 1024 * 1024;
const ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg'
]);

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const round = value => Math.round(value * 100) / 100;
const dateOrNull = value => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

function validateQuestions(input) {
  const errors = [];
  if (!Array.isArray(input)) return { errors: ['Questions must be a list.'], questions: [] };

  const questions = input.map((raw, index) => {
    const number = index + 1;
    const prompt = text(raw?.prompt, 1000);
    const type = TYPES.has(raw?.type) ? raw.type : 'single';
    const marks = Number(raw?.marks);
    if (prompt.length < 3) errors.push(`Question ${number} needs a question of at least 3 characters.`);
    if (!Number.isFinite(marks) || marks < 0 || marks > 100) errors.push(`Question ${number} marks must be between 0 and 100.`);

    let options = Array.isArray(raw?.options) ? raw.options.map(option => String(option).trim()).filter(Boolean) : [];
    let correct = Array.isArray(raw?.correct) ? raw.correct.map(Number) : [];
    if (type === 'truefalse') {
      options = ['True', 'False'];
      if (correct.length !== 1 || ![0, 1].includes(correct[0])) errors.push(`Question ${number} needs True or False as its answer.`);
    } else if (type === 'single' || type === 'multiple') {
      if (options.length < 2 || options.length > 8) errors.push(`Question ${number} needs 2 to 8 options.`);
      if (!correct.length) errors.push(`Question ${number} needs at least one correct option.`);
      if (correct.some(option => !Number.isInteger(option) || option < 0 || option >= options.length)) {
        errors.push(`Question ${number} points at an option that does not exist.`);
      }
      if (type === 'single' && correct.length !== 1) errors.push(`Question ${number} must have exactly one correct option.`);
    } else {
      options = [];
      correct = [];
    }

    return {
      prompt,
      type,
      options,
      correct: [...new Set(correct)].sort((a, b) => a - b),
      modelAnswer: text(raw?.modelAnswer, 2000),
      explanation: text(raw?.explanation, 1000),
      marks: Number.isFinite(marks) ? Math.min(100, Math.max(0, round(marks))) : 0,
      negativeMarks: Number.isFinite(Number(raw?.negativeMarks))
        ? Math.min(100, Math.max(0, round(Number(raw.negativeMarks))))
        : 0
    };
  });

  return { errors, questions };
}

/** The assessment as its teacher sees it, answer key included. */
function teacherView(assessment) {
  return {
    id: String(assessment.id),
    courseId: String(assessment.course),
    title: assessment.title,
    description: assessment.description,
    kind: assessment.kind,
    questions: assessment.questions.map(question => ({
      id: String(question._id),
      prompt: question.prompt,
      type: question.type,
      options: question.options,
      correct: question.correct,
      modelAnswer: question.modelAnswer,
      explanation: question.explanation,
      marks: question.marks,
      negativeMarks: question.negativeMarks
    })),
    maxMarks: assessment.maxMarks,
    durationMinutes: assessment.durationMinutes,
    attemptsAllowed: assessment.attemptsAllowed,
    shuffleQuestions: assessment.shuffleQuestions,
    negativeMarking: assessment.negativeMarking,
    availableFrom: assessment.availableFrom,
    dueAt: assessment.dueAt,
    allowLate: assessment.allowLate,
    published: assessment.published,
    createdAt: assessment.createdAt
  };
}

/** What a student sees before submitting: no answer key, no explanations. */
function studentView(assessment, attempts = []) {
  const used = attempts.filter(row => row.status !== 'in_progress').length;
  const best = attempts.reduce(
    (value, row) => (row.marks !== null && (value === null || row.marks > value) ? row.marks : value),
    null
  );
  return {
    id: String(assessment.id),
    courseId: String(assessment.course),
    title: assessment.title,
    description: assessment.description,
    kind: assessment.kind,
    maxMarks: assessment.maxMarks,
    durationMinutes: assessment.durationMinutes,
    attemptsAllowed: assessment.attemptsAllowed,
    attemptsUsed: used,
    attemptsLeft: Math.max(0, assessment.attemptsAllowed - used),
    bestMarks: best,
    dueAt: assessment.dueAt,
    availableFrom: assessment.availableFrom,
    published: assessment.published,
    questionCount: assessment.questions.length,
    createdAt: assessment.createdAt
  };
}

function attemptView(attempt, assessment, { reveal = false } = {}) {
  const paper = (attempt.paper || []).map(item => {
    const options = (item.options || []).map((option, presentIndex) => ({ text: option.text, presentIndex }));
    const source = assessment?.questions?.find(question => String(question.id) === String(item._id));
    const answer = attempt.answers?.find(row => String(row.question) === String(item._id));
    const shown = {
      id: item._id,
      prompt: item.prompt,
      type: item.type,
      marks: item.marks,
      options
    };
    if (reveal && source) {
      shown.correct = (item.options || [])
        .map((option, presentIndex) => (source.correct.includes(option.sourceIndex) ? presentIndex : -1))
        .filter(index => index >= 0);
      shown.explanation = source.explanation;
      shown.modelAnswer = source.modelAnswer;
    }
    return { ...shown, selected: answer?.selected || [], text: answer?.text || '', awarded: answer?.awarded ?? null };
  });

  return {
    id: String(attempt.id),
    assessmentId: String(attempt.assessment),
    status: attempt.status,
    marks: attempt.marks,
    maxMarks: attempt.maxMarks,
    autoMarks: attempt.autoMarks,
    feedback: attempt.feedback,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    durationSeconds: attempt.durationSeconds,
    attachmentName: attempt.attachment?.name || '',
    paper
  };
}

async function loadAssessment(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND);
  try {
    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) return res.status(404).json(NOT_FOUND);
    req.assessment = assessment;
    return next();
  } catch (error) {
    return next(error);
  }
}

const managingTeacher = async (req, res, next) => {
  try {
    const course = await findCourse(req.assessment.course);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found.' });
    if (!canManageCourse(course, req.user)) return res.status(403).json(FORBIDDEN);
    req.course = course;
    return next();
  } catch (error) {
    return next(error);
  }
};

async function validatePaper(req, res, assessment) {
  // A draft is saved as-is; publishing requires every question to make sense.
  const { errors, questions } = validateQuestions(req.body?.questions ?? assessment.questions);
  if (errors.length) {
    res.status(400).json({ success: false, message: 'Validation failed', errors });
    return null;
  }
  return questions;
}

function readAttachment(raw) {
  if (!raw || !raw.data) return null;
  const name = text(raw.name, 120) || 'attachment';
  const type = text(raw.type, 80);
  const size = Number(raw.size) || 0;
  if (!ATTACHMENT_TYPES.has(type)) return { error: 'Use a PDF, Word, text or image file.' };
  if (size > MAX_ATTACHMENT) return { error: 'The file must be 1.5 MB or smaller.' };
  if (!String(raw.data).startsWith('data:') || String(raw.data).length > MAX_ATTACHMENT * 1.6) {
    return { error: 'That file could not be read. Try a smaller file.' };
  }
  return { attachment: { name, type, size, data: String(raw.data) } };
}

function expiryOf(assessment, startedAt) {
  if (!assessment.durationMinutes) return null;
  return new Date(startedAt.getTime() + assessment.durationMinutes * 60000);
}

/** Grade a saved attempt with the server's key. Used by submit and by expiry. */
async function finalise(attempt, assessment, { submit = true } = {}) {
  const { answers, autoMarks, needsReview } = gradePaper(attempt.paper, assessment.questions, attempt.answers);
  attempt.answers = answers.map(answer => {
    const row = { question: answer.question, selected: answer.selected, text: answer.text, awarded: answer.awarded };
    if (answer.correct !== null) row.correct = answer.correct;
    return row;
  });

  const submission = attempt.answers.find(answer => answer.text.trim().length > 0);
  if (assessment.kind === 'assignment' || (needsReview && !submission && assessment.kind !== 'assignment')) {
    attempt.status = 'pending_review';
  } else if (needsReview) {
    attempt.status = 'pending_review';
  } else {
    attempt.status = 'graded';
  }

  attempt.autoMarks = autoMarks;
  attempt.maxMarks = assessment.maxMarks;
  attempt.marks = attempt.status === 'graded' ? autoMarks : null;
  if (submit) attempt.submittedAt = attempt.submittedAt || new Date();
  return attempt;
}

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// ---- Teacher: reusable question banks -----------------------------------------

router.get('/banks', run(async (req, res) => {
  if (!['teacher', 'developer'].includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Question banks belong to teachers.' });
  }
  const filter = req.user.role === 'developer' ? {} : { teacher: req.user.id };
  if (req.query.course && mongoose.isValidObjectId(req.query.course)) filter.course = req.query.course;
  const banks = await QuestionBank.find(filter).sort({ createdAt: -1 }).lean();
  return res.status(200).json({
    success: true,
    banks: banks.map(bank => ({
      id: String(bank._id),
      courseId: String(bank.course),
      title: bank.title,
      questionCount: bank.questions.length,
      questions: bank.questions.map(question => ({ ...question, id: String(question._id) })),
      createdAt: bank.createdAt
    }))
  });
}));

router.post('/banks', run(async (req, res) => {
  const course = await findCourse(req.body?.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found.' });
  if (!canManageCourse(course, req.user)) return res.status(403).json(FORBIDDEN);

  const title = text(req.body?.title, 140);
  if (title.length < 2) return res.status(400).json({ success: false, message: 'Give the bank a title.' });
  const { errors, questions } = validateQuestions(req.body?.questions || []);
  if (errors.length || !questions.length) {
    return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.length ? errors : ['Add at least one question.'] });
  }
  const bank = await QuestionBank.create({ teacher: req.user.id, course: course.id, title, questions });
  return res.status(201).json({ success: true, message: 'Question bank saved.', bank: { id: String(bank.id), title: bank.title, questionCount: bank.questions.length } });
}));

// ---- Teacher: mark and release -------------------------------------------------

router.get('/submissions', run(async (req, res) => {
  if (!['teacher', 'developer'].includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Only teachers review submissions.' });
  }
  const filter = { submittedAt: { $ne: null } };
  if (['pending_review', 'reviewed', 'graded'].includes(String(req.query.status))) filter.status = req.query.status;
  if (req.query.courseId && mongoose.isValidObjectId(req.query.courseId)) filter.course = req.query.courseId;

  const attempts = await AssessmentAttempt.find(filter)
    .sort({ submittedAt: -1 })
    .limit(100)
    .populate('student', 'name email')
    .populate('assessment', 'title kind maxMarks course')
    .populate('course', 'title teacher')
    .lean();

  const mine = attempts.filter(
    row => req.user.role === 'developer' || String(row.course?.teacher) === String(req.user.id)
  );
  return res.status(200).json({
    success: true,
    submissions: mine.map(row => ({
      id: String(row._id),
      student: { id: String(row.student?._id || ''), name: row.student?.name || 'Student', email: row.student?.email || '' },
      assessment: { id: String(row.assessment?._id || ''), title: row.assessment?.title || 'Assessment', kind: row.assessment?.kind },
      course: { id: String(row.course?._id || ''), title: row.course?.title || '' },
      status: row.status,
      marks: row.marks,
      autoMarks: row.autoMarks,
      maxMarks: row.maxMarks,
      feedback: row.feedback,
      submittedAt: row.submittedAt,
      answers: row.answers
        .filter(answer => answer.text)
        .map(answer => ({ question: String(answer.question), text: answer.text, awarded: answer.awarded })),
      attachmentName: row.attachment?.name || ''
    }))
  });
}));

router.patch('/:id/attempts/:attemptId/review', loadAssessment, managingTeacher, run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.attemptId)) return res.status(404).json(ATTEMPT_NOT_FOUND);
  const attempt = await AssessmentAttempt.findOne({ _id: req.params.attemptId, assessment: req.assessment.id });
  if (!attempt) return res.status(404).json(ATTEMPT_NOT_FOUND);

  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const errors = [];
  let manual = 0;

  for (const item of items) {
    const answer = attempt.answers.find(row => String(row.question) === String(item?.question));
    const question = req.assessment.questions.find(row => String(row.id) === String(item?.question));
    if (!answer || !question) {
      errors.push('That answer is not part of this submission.');
      continue;
    }
    const awarded = Number(item.awarded);
    if (!Number.isFinite(awarded) || awarded < 0 || awarded > question.marks) {
      errors.push(`Marks for "${question.prompt.slice(0, 40)}" must be between 0 and ${question.marks}.`);
      continue;
    }
    answer.awarded = round(awarded);
    manual += round(awarded);
  }

  const objective = attempt.answers
    .filter(row => {
      const question = req.assessment.questions.find(item => String(item.id) === String(row.question));
      return question && question.type !== 'short';
    })
    .reduce((sum, row) => sum + (row.awarded || 0), 0);
  const subjective = attempt.answers
    .filter(row => {
      const question = req.assessment.questions.find(item => String(item.id) === String(row.question));
      return question && question.type === 'short';
    });
  const unreviewed = subjective.filter(row => row.awarded === null || row.awarded === undefined);

  if (req.assessment.kind === 'assignment') {
    const awarded = Number(req.body?.marks);
    if (!Number.isFinite(awarded) || awarded < 0 || awarded > req.assessment.maxMarks) {
      errors.push(`Marks must be between 0 and ${req.assessment.maxMarks}.`);
    }
  }
  if (errors.length) return res.status(400).json({ success: false, message: 'Validation failed', errors });
  if (unreviewed.length) {
    return res.status(400).json({ success: false, message: 'Give every written answer its marks before releasing.' });
  }

  const feedback = text(req.body?.feedback, 4000);
  attempt.status = 'reviewed';
  attempt.manualMarks = req.assessment.kind === 'assignment' ? Number(req.body?.marks) : manual;
  attempt.marks =
    req.assessment.kind === 'assignment'
      ? round(Number(req.body?.marks))
      : round(objective + subjective.reduce((sum, row) => sum + (row.awarded || 0), 0));
  attempt.feedback = feedback;
  attempt.reviewedBy = req.user.id;
  attempt.reviewedAt = new Date();
  attempt.releasedAt = new Date();
  await attempt.save();

  await notifyUser(attempt.student, {
    type: 'result',
    title: `${req.assessment.title} marked`,
    body: feedback || `You scored ${attempt.marks} of ${attempt.maxMarks}.`,
    link: `/student/assessments/${req.assessment.id}`
  });
  await awardAchievements(attempt.student);

  return res.status(200).json({
    success: true,
    message: 'Marks and feedback released.',
    attempt: attemptView(attempt, req.assessment, { reveal: true })
  });
}));

// ---- Reads ---------------------------------------------------------------------

router.get('/', run(async (req, res) => {
  const filter = {};
  if (req.query.course && mongoose.isValidObjectId(req.query.course)) filter.course = req.query.course;
  if (KINDS.has(String(req.query.kind))) filter.kind = req.query.kind;

  if (['teacher', 'developer'].includes(req.user.role)) {
    if (req.user.role === 'teacher') filter.teacher = req.user.id;
    const assessments = await Assessment.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json({
      success: true,
      assessments: assessments.map(assessment => ({
        ...teacherView({ ...assessment, id: assessment._id }),
        submissionCount: undefined
      }))
    });
  }

  filter.published = true;
  const enrollments = await Enrollment.find({ student: req.user.id }).select('course').lean();
  filter.course = filter.course
    ? filter.course
    : { $in: enrollments.map(row => row.course) };
  const assessments = await Assessment.find(filter).sort({ dueAt: 1 }).lean();
  const attempts = await AssessmentAttempt.find({
    student: req.user.id,
    assessment: { $in: assessments.map(row => row._id) }
  }).lean();
  return res.status(200).json({
    success: true,
    assessments: assessments.map(assessment =>
      studentView({ ...assessment, id: assessment._id }, attempts.filter(row => String(row.assessment) === String(assessment._id)))
    )
  });
}));

router.get('/:id', loadAssessment, run(async (req, res) => {
  if (['teacher', 'developer'].includes(req.user.role)) {
    const course = await findCourse(req.assessment.course);
    if (req.user.role === 'developer' || String(course?.teacher) === String(req.user.id)) {
      return res.status(200).json({ success: true, assessment: teacherView(req.assessment) });
    }
  }
  if (!req.assessment.published) return res.status(404).json(NOT_FOUND);
  if (!(await isEnrolled(req.user.id, req.assessment.course))) {
    return res.status(403).json({ success: false, message: 'Enrol in the course to open this assessment.' });
  }
  const attempts = await AssessmentAttempt.find({ student: req.user.id, assessment: req.assessment.id }).lean();
  return res.status(200).json({
    success: true,
    assessment: studentView(req.assessment, attempts),
    attempts: attempts.map(row => attemptView(row, req.assessment, { reveal: row.status !== 'in_progress' }))
  });
}));

// ---- Teacher: authoring --------------------------------------------------------

router.post('/', run(async (req, res) => {
  const course = await findCourse(req.body?.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found.' });
  if (!canManageCourse(course, req.user)) return res.status(403).json(FORBIDDEN);

  const title = text(req.body?.title, 140);
  const kind = KINDS.has(req.body?.kind) ? req.body.kind : 'quiz';
  if (title.length < 2) return res.status(400).json({ success: false, message: 'Give the assessment a title.' });

  const { errors, questions } = validateQuestions(req.body?.questions || []);
  if (errors.length) return res.status(400).json({ success: false, message: 'Validation failed', errors });
  if (kind !== 'assignment' && !questions.length) {
    return res.status(400).json({ success: false, message: 'Add at least one question.' });
  }

  const assessment = await Assessment.create({
    course: course.id,
    teacher: req.user.id,
    title,
    description: text(req.body?.description, 3000),
    kind,
    questions,
    durationMinutes: Math.max(0, Math.min(600, Number(req.body?.durationMinutes) || 0)),
    attemptsAllowed: Math.max(1, Math.min(20, Number(req.body?.attemptsAllowed) || 3)),
    shuffleQuestions: req.body?.shuffleQuestions !== false,
    negativeMarking: Boolean(req.body?.negativeMarking),
    availableFrom: dateOrNull(req.body?.availableFrom),
    dueAt: dateOrNull(req.body?.dueAt),
    allowLate: Boolean(req.body?.allowLate),
    published: Boolean(req.body?.published)
  });

  if (kind === 'assignment') {
    const maxMarks = Number(req.body?.maxMarks);
    assessment.maxMarks = Number.isFinite(maxMarks) && maxMarks > 0 ? Math.min(100, maxMarks) : 10;
    await assessment.save();
  }

  if (assessment.published) {
    await notifyCourse(course.id, {
      type: 'assessment',
      title: `New ${assessment.kind}: ${assessment.title}`,
      body: `${course.title} has new work for you.`,
      link: `/student/assessments/${assessment.id}`
    });
  }

  return res.status(201).json({ success: true, message: 'Assessment created.', assessment: teacherView(assessment) });
}));

router.patch('/:id', loadAssessment, managingTeacher, run(async (req, res) => {
  const body = req.body || {};
  if (body.title !== undefined) {
    const title = text(body.title, 140);
    if (title.length < 2) return res.status(400).json({ success: false, message: 'Give the assessment a title.' });
    req.assessment.title = title;
  }
  if (body.description !== undefined) req.assessment.description = text(body.description, 3000);
  if (body.questions !== undefined) {
    const questions = await validatePaper(req, res, req.assessment);
    if (!questions) return undefined;
    req.assessment.questions = questions;
  }
  if (body.durationMinutes !== undefined) req.assessment.durationMinutes = Math.max(0, Math.min(600, Number(body.durationMinutes) || 0));
  if (body.attemptsAllowed !== undefined) req.assessment.attemptsAllowed = Math.max(1, Math.min(20, Number(body.attemptsAllowed) || 3));
  if (body.shuffleQuestions !== undefined) req.assessment.shuffleQuestions = Boolean(body.shuffleQuestions);
  if (body.negativeMarking !== undefined) req.assessment.negativeMarking = Boolean(body.negativeMarking);
  if (body.availableFrom !== undefined) req.assessment.availableFrom = dateOrNull(body.availableFrom);
  if (body.dueAt !== undefined) req.assessment.dueAt = dateOrNull(body.dueAt);
  if (body.allowLate !== undefined) req.assessment.allowLate = Boolean(body.allowLate);
  if (body.published !== undefined) req.assessment.published = Boolean(body.published);
  if (body.maxMarks !== undefined && req.assessment.kind === 'assignment') {
    const maxMarks = Number(body.maxMarks);
    if (Number.isFinite(maxMarks) && maxMarks > 0) req.assessment.maxMarks = Math.min(100, maxMarks);
  }

  if (req.assessment.published && !req.assessment.questions.length && req.assessment.kind !== 'assignment') {
    return res.status(400).json({ success: false, message: 'Add at least one question before publishing.' });
  }
  await req.assessment.save();

  if (body.published === true) {
    await notifyCourse(req.assessment.course, {
      type: 'assessment',
      title: `New work: ${req.assessment.title}`,
      body: 'A new assessment is open on your course.',
      link: `/student/assessments/${req.assessment.id}`
    });
  }
  return res.status(200).json({ success: true, message: 'Assessment updated.', assessment: teacherView(req.assessment) });
}));

router.delete('/:id', loadAssessment, managingTeacher, run(async (req, res) => {
  await AssessmentAttempt.deleteMany({ assessment: req.assessment.id });
  await req.assessment.deleteOne();
  return res.status(204).end();
}));

// ---- Student: attempts ---------------------------------------------------------

router.post('/:id/attempts', loadAssessment, run(async (req, res) => {
  const assessment = req.assessment;
  if (!assessment.published) return res.status(404).json(NOT_FOUND);
  if (!(await isEnrolled(req.user.id, assessment.course))) {
    return res.status(403).json({ success: false, message: 'Enrol in the course to take this assessment.' });
  }
  const now = new Date();
  if (assessment.availableFrom && now < assessment.availableFrom) {
    return res.status(409).json({ success: false, message: 'This assessment is not open yet.' });
  }
  if (assessment.dueAt && now > assessment.dueAt && !assessment.allowLate) {
    return res.status(409).json({ success: false, message: 'The deadline for this assessment has passed.' });
  }

  const attempts = await AssessmentAttempt.find({ assessment: assessment.id, student: req.user.id }).lean();
  if (!attempts.some(row => row.status === 'in_progress')) {
    const used = attempts.filter(row => row.status !== 'in_progress').length;
    if (used >= assessment.attemptsAllowed) {
      return res.status(409).json({ success: false, message: 'You have used all attempts for this assessment.' });
    }
  }

  const open = await AssessmentAttempt.findOne({
    assessment: assessment.id,
    student: req.user.id,
    status: 'in_progress'
  });
  if (open) {
    if (open.expiresAt && new Date() > open.expiresAt) {
      await finalise(open, assessment);
      await open.save();
      await awardAchievements(req.user.id);
      return res.status(201).json({
        success: true,
        message: 'Time ran out on that attempt; it has been submitted.',
        attempt: attemptView(open, assessment, { reveal: true })
      });
    }
    return res.status(200).json({
      success: true,
      message: 'Continuing your attempt.',
      attempt: attemptView(open, assessment)
    });
  }

  const paper = buildPaper(assessment.questions, { shuffleQuestions: assessment.shuffleQuestions });
  const attempt = await AssessmentAttempt.create({
    assessment: assessment.id,
    student: req.user.id,
    course: assessment.course,
    paper,
    answers: paper.map(item => ({ question: item._id, selected: [], text: '' })),
    maxMarks: assessment.maxMarks,
    startedAt: now,
    expiresAt: expiryOf(assessment, now)
  });
  return res.status(201).json({
    success: true,
    message: assessment.kind === 'assignment' ? 'Assignment opened.' : 'Assessment started.',
    attempt: attemptView(attempt, assessment)
  });
}));

router.get('/:id/attempts', loadAssessment, run(async (req, res) => {
  const filter = { assessment: req.assessment.id };
  if (!['teacher', 'developer'].includes(req.user.role)) filter.student = req.user.id;
  else {
    const course = await findCourse(req.assessment.course);
    if (req.user.role !== 'developer' && String(course?.teacher) !== String(req.user.id)) {
      return res.status(403).json(FORBIDDEN);
    }
  }
  const attempts = await AssessmentAttempt.find(filter)
    .sort({ createdAt: -1 })
    .populate('student', 'name email')
    .lean();
  return res.status(200).json({
    success: true,
    attempts: attempts.map(row => ({
      ...attemptView(row, req.assessment, { reveal: row.status !== 'in_progress' }),
      student: row.student ? { id: String(row.student._id), name: row.student.name, email: row.student.email } : null
    }))
  });
}));

async function loadOwnAttempt(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.attemptId)) return res.status(404).json(ATTEMPT_NOT_FOUND);
  const attempt = await AssessmentAttempt.findOne({
    _id: req.params.attemptId,
    assessment: req.assessment.id,
    student: req.user.id
  });
  if (!attempt) return res.status(404).json(ATTEMPT_NOT_FOUND);
  req.attempt = attempt;
  return next();
}

router.get('/:id/attempts/:attemptId', loadAssessment, loadOwnAttempt, run(async (req, res) => {
  const reveal = req.attempt.status !== 'in_progress' && req.attempt.status !== 'pending_review';
  return res.status(200).json({ success: true, attempt: attemptView(req.attempt, req.assessment, { reveal }) });
}));

router.put('/:id/attempts/:attemptId', loadAssessment, loadOwnAttempt, run(async (req, res) => {
  if (req.attempt.status !== 'in_progress') {
    return res.status(409).json({ success: false, message: 'This attempt is already submitted.' });
  }
  if (req.attempt.expiresAt && new Date() > req.attempt.expiresAt) {
    await finalise(req.attempt, req.assessment);
    await req.attempt.save();
    return res.status(409).json({ success: false, message: 'Time ran out on this attempt; it has been submitted.' });
  }

  const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
  for (const answer of answers) {
    const row = req.attempt.answers.find(item => String(item.question) === String(answer?.question));
    if (!row) continue;
    if (Array.isArray(answer.selected)) {
      row.selected = [...new Set(answer.selected.map(Number).filter(Number.isInteger))].slice(0, 8);
    }
    if (typeof answer.text === 'string') row.text = answer.text.slice(0, 20000);
  }
  await req.attempt.save();
  return res.status(200).json({ success: true, message: 'Draft saved.', savedAt: new Date() });
}));

router.post('/:id/attempts/:attemptId/submit', loadAssessment, loadOwnAttempt, run(async (req, res) => {
  if (req.attempt.status !== 'in_progress') {
    return res.status(409).json({ success: false, message: 'This attempt is already submitted.' });
  }

  const answers = Array.isArray(req.body?.answers) ? req.body.answers : req.attempt.answers;
  for (const answer of answers) {
    const row = req.attempt.answers.find(item => String(item.question) === String(answer?.question));
    if (!row) continue;
    if (Array.isArray(answer.selected)) {
      row.selected = [...new Set(answer.selected.map(Number).filter(Number.isInteger))].slice(0, 8);
    }
    if (typeof answer.text === 'string') row.text = answer.text.slice(0, 20000);
  }

  const attachment = readAttachment(req.body?.attachment);
  if (attachment?.error) return res.status(400).json({ success: false, message: attachment.error });
  if (attachment?.attachment) req.attempt.attachment = attachment.attachment;

  const now = new Date();
  const late = Boolean(req.assessment.dueAt && now > req.assessment.dueAt);
  if (late && !req.assessment.allowLate) {
    return res.status(409).json({ success: false, message: 'The deadline for this assessment has passed.' });
  }

  await finalise(req.attempt, req.assessment);
  req.attempt.durationSeconds = Math.round((now - new Date(req.attempt.startedAt)) / 1000);
  await req.attempt.save();

  await awardAchievements(req.user.id);
  if (req.attempt.status === 'pending_review') {
    await notifyUser(req.assessment.teacher, {
      type: 'feedback',
      title: `Review needed: ${req.assessment.title}`,
      body: 'A student submitted work with written answers.',
      link: '/teacher/review'
    });
  } else {
    await notifyUser(req.user.id, {
      type: 'result',
      title: `${req.assessment.title} marked`,
      body: `You scored ${req.attempt.marks} of ${req.attempt.maxMarks}.`,
      link: `/student/assessments/${req.assessment.id}`
    });
  }

  return res.status(201).json({
    success: true,
    message:
      req.attempt.status === 'pending_review'
        ? 'Submitted. Your written work is waiting for your teacher.'
        : 'Submitted and marked.',
    attempt: attemptView(req.attempt, req.assessment, { reveal: true })
  });
}));

export default router;
