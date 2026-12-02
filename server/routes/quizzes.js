import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getQuiz } from '../lib/quiz.js';
import { prewarmChapter } from '../lib/chapterPack.js';
import { modelFailure, probeProviders } from '../lib/model.js';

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

// Opening a lesson starts its chapter's quiz and assignment now, so neither page has to
// wait for a 25-second model reply later. The answer does not wait for the model.
router.post('/warm', (req, res) => {
  const topic = String(req.body?.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  prewarmChapter(
    String(req.body?.subject || ''),
    topic,
    String(req.body?.video || '').trim()
  );
  res.set('Cache-Control', 'no-store');
  return res.status(202).json({
    success: true,
    message: 'Writing this chapter’s quiz and assignment.'
  });
});

// Diagnosing a quiet provider needs the answer from the server's own address.
router.get('/model-check', async (req, res, next) => {
  if (!req.get('x-model-debug')) return res.status(404).json({ success: false, message: 'Not found.' });
  try {
    return res.status(200).json({ success: true, providers: await probeProviders() });
  } catch (error) {
    return next(error);
  }
});

router.get('/', (req, res, next) => {
  const topic = String(req.query.topic || '').trim();
  if (!topic) return res.status(400).json(NO_TOPIC);

  const subject = String(req.query.subject || '');
  // The finished video's title helps name the chapter, but the chapter is required.
  const lesson = String(req.query.video || '').trim();
  getQuiz(subject, topic, lesson)
    .then(quiz => {
      if (!quiz) {
        if (req.get('x-model-debug')) res.set('x-model-status', modelFailure());
        return res.status(502).json(UNAVAILABLE);
      }
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({ success: true, subject, ...quiz });
    })
    .catch(next);
});

export default router;
