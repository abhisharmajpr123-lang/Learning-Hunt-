import { Router } from 'express';
import Achievement from '../models/Achievement.js';
import { requireAuth } from '../middleware/auth.js';
import { achievementBoard } from '../lib/achievements.js';

// Mounted at /api/achievements — the server's record of what this account earned.
const router = Router();
const run = handler => (req, res, next) => handler(req, res, next).catch(next);

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', run(async (req, res) => {
  const board = await achievementBoard(req.user.id);
  return res.status(200).json({
    success: true,
    achievements: board,
    earnedCount: board.filter(item => item.earned).length
  });
}));

export default router;
