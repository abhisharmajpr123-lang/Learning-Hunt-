import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getAssignment } from '../lib/assignments.js';
import { markAnswer } from '../lib/marking.js';
import { modelFailure } from '../lib/model.js';
import Submission from '../models/Submission.js';

// Mounted at /api/assignments — the work set for a watched lesson, and its submission.
const router = Router();

const NO_TOPIC = { success: false, message: 'Name the lesson topic to get its assignment.' };
const UNAVAILABLE = {
  success: false,
  message: 'That assignment could not be loaded right now. Try again in a moment.'
};
const NOT_MARKED = {
  success: false,
  message: 'Your answer could not be marked right now. Try again in a moment.'
};
const MIN_ANSWER = 20;
const MAX_ANSWER = 5000;

const topicKey = topic => String(topic || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** What the client sees about a submission. */
const publicSubmission = row => ({
  id: String(row._id),
  subject: row.subject,
  topic: row.topic,
  lessonTitle: row.lessonTitle,
  assignmentTitle: row.assignmentTitle,
  marks: row.marks,
  outOf: row.outOf,
  feedback: row.feedback,
  submittedAt: row.createdAt
});

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const run = handler => (req, res, next) => handler(req, res, next).catch(next);

router.get('/', run(async (req, res) => {
  const topic = String(req.query.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  const assignment = await getAssignment(
    String(req.query.subject || ''),
    topic,
    String(req.query.video || '')
  );
  if (!assignment) {
    if (req.get('x-model-debug')) res.set('x-model-status', modelFailure());
    return res.status(502).json(UNAVAILABLE);
  }
  return res.status(200).json({ success: true, ...assignment });
}));

// The marks this student was given for that chapter's assignment, if they submitted it.
router.get('/submission', run(async (req, res) => {
  const topic = String(req.query.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  const row = await Submission.findOne({ student: req.user.id, topicKey: topicKey(topic) })
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ success: true, submission: row ? publicSubmission(row) : null });
}));

// The answer is marked against the chapter's task, and the marks are saved on the account.
router.post('/submit', run(async (req, res) => {
  const body = req.body || {};
  const topic = String(body.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  const answer = String(body.answer || '').trim().slice(0, MAX_ANSWER);
  if (answer.length < MIN_ANSWER) {
    return res.status(400).json({
      success: false,
      message: 'Write at least a sentence or two so your answer can be marked.'
    });
  }

  const assignment = await getAssignment(
    String(body.subject || ''),
    topic,
    String(body.lessonTitle || '')
  );
  if (!assignment) {
    if (req.get('x-model-debug')) res.set('x-model-status', modelFailure());
    return res.status(502).json(UNAVAILABLE);
  }

  const marked = await markAnswer(assignment, answer);
  if (!marked) {
    if (req.get('x-model-debug')) res.set('x-model-status', modelFailure());
    return res.status(502).json(NOT_MARKED);
  }

  const row = await Submission.create({
    student: req.user.id,
    topicKey: topicKey(topic),
    subject: assignment.subject,
    topic: assignment.topic,
    lessonTitle: assignment.lessonTitle,
    assignmentTitle: assignment.title,
    answer,
    ...marked
  });

  return res.status(201).json({ success: true, submission: publicSubmission(row.toObject()) });
}));

export default router;
