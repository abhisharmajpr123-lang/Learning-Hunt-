import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getQuiz } from '../lib/quiz.js';

// Mounted at /api/quizzes — practice questions for the lesson a student watched.
const router = Router();

const NO_TOPIC = {
  success: false,
  message: 'Name the watched lesson so its quiz can match the video.'
};
const UNAVAILABLE = {
  success: false,
  message: 'Quiz questions are unavailable right now. Try again in a moment.'
};

router.use(requireAuth);

router.get('/', (req, res, next) => {
  const topic = String(req.query.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  const subject = String(req.query.subject || '');
  // The finished video's title helps name the chapter, but the chapter is required.
  const lesson = String(req.query.video || '').trim();
  getQuiz(subject, topic, lesson)
    .then(quiz => {
      if (!quiz) return res.status(502).json(UNAVAILABLE);
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({ success: true, subject, ...quiz });
    })
    .catch(next);
});

export default router;
