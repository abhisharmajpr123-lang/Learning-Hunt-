import { Router } from 'express';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { prewarmChapter } from '../lib/chapterPack.js';
import { getTrack } from '../data/curriculum.js';

// Mounted at /api/study — the signed-in student's chosen subjects, class picks and
// learning progress, stored on the account so they survive signing out and back in.
const router = Router();

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVITY_TYPES = new Set(['video', 'quiz', 'assignment', 'test']);
const MAX_SELECTED = 60;
const MAX_ACTIVITIES = 100;

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const count = (value, max = 1000) =>
  Number.isFinite(value) ? Math.min(Math.max(Math.floor(value), 0), max) : 0;
const object = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

const CBSE_KEY = /^cbse:([a-z0-9-]{1,40}):([a-z0-9-]{1,40})$/;

/** The study document a brand-new account has, used by the settings page's reset. */
const emptyStudy = () => ({
  selected: [],
  classes: {},
  activities: [],
  rewards: {
    xp: 0,
    streak: 0,
    lastActive: null,
    daily: { date: null, video: 0, quiz: 0, assignment: 0, test: 0, total: 0 }
  }
});

/**
 * A chosen subject is a catalogue subject id, or a CBSE key naming a class and a
 * subject that class actually teaches. Both live in the same saved list.
 */
function isChosenSubject(value) {
  if (typeof value !== 'string') return false;
  if (OBJECT_ID.test(value)) return true;
  const match = value.match(CBSE_KEY);
  if (!match) return false;
  return Boolean(getTrack(match[1])?.subjects.some(subject => subject.id === match[2]));
}

/** Keep only well-formed subject ids and { trackId, label } class choices. */
function cleanSelection(body = {}) {
  const selected = Array.isArray(body.selected) ? body.selected.filter(isChosenSubject) : [];

  const classes = {};
  for (const [subjectId, choice] of Object.entries(object(body.classes))) {
    if (!OBJECT_ID.test(subjectId)) continue;
    if (typeof choice?.trackId !== 'string' || typeof choice?.label !== 'string') continue;
    classes[subjectId] = { trackId: choice.trackId.slice(0, 40), label: choice.label.slice(0, 40) };
  }

  return { selected: [...new Set(selected)].slice(0, MAX_SELECTED), classes };
}

/** Keep the recent activity feed and the XP/streak counters. */
function cleanProgress(body = {}) {
  const progress = object(body.progress);

  const activities = Array.isArray(progress.activities)
    ? progress.activities.flatMap(item => {
        if (!item || typeof item !== 'object' || !ACTIVITY_TYPES.has(item.type)) return [];
        const row = {
          id: Number.isFinite(item.id) ? item.id : text(item.id, 40),
          type: item.type,
          title: text(item.title, 120),
          subject: text(item.subject, 60),
          detail: text(item.detail, 120),
          date: text(item.date, 40),
          score: Number.isFinite(item.score) ? count(item.score, 100) : null,
          createdAt: count(item.createdAt, 1e15)
        };
        // Only a lesson opened from a unit page carries a video id, and that is what
        // tells a real watch apart from a demo activity row.
        const videoId = text(item.videoId, 32);
        if (videoId) row.videoId = videoId;
        // The chapter a lesson covered, so its quiz stays about that chapter.
        const chapter = text(item.chapter, 120);
        if (chapter) row.chapter = chapter;
        return [row];
      })
    : [];

  const rewards = object(progress.rewards);
  const daily = object(rewards.daily);

  return {
    activities: activities.slice(0, MAX_ACTIVITIES),
    rewards: {
      xp: count(rewards.xp, 1e6),
      streak: count(rewards.streak, 1e5),
      lastActive: DAY.test(rewards.lastActive) ? rewards.lastActive : null,
      daily: {
        date: DAY.test(daily.date) ? daily.date : null,
        video: count(daily.video),
        quiz: count(daily.quiz),
        assignment: count(daily.assignment),
        test: count(daily.test),
        total: count(daily.total)
      }
    }
  };
}

function cleanStudy(body = {}) {
  return { ...cleanSelection(body), ...cleanProgress(body) };
}

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const run = handler => (req, res, next) => handler(req, res, next).catch(next);

router.get('/', run(async (req, res) => {
  // requireAuth just read this user, so the document exists.
  const user = await User.findById(req.user.id).select('study');
  return res.status(200).json({ success: true, study: user.study });
}));

// Clear the subjects, class picks and progress saved on the account.
router.delete('/', run(async (req, res) => {
  const user = await User.findById(req.user.id).select('study');
  user.set('study', emptyStudy());
  await user.save();
  return res.status(200).json({ success: true, message: 'Learning data reset.', study: user.study });
}));

router.put('/', run(async (req, res) => {
  const study = cleanStudy(req.body);
  // The previous copy tells a newly watched video apart from one already counted.
  const before = await User.findOneAndUpdate(
    { _id: req.user.id },
    { $set: { study } },
    { new: false }
  )
    .select('study.progress.activities')
    .lean();

  const alreadyWatched = new Set(
    (before?.study?.progress?.activities || []).map(item => item?.videoId).filter(Boolean)
  );
  const fresh = study.activities.find(
    item => item.type === 'video' && item.videoId && item.chapter && !alreadyWatched.has(item.videoId)
  );
  // Writing the chapter now means its quiz and assignment open without a spinner.
  if (fresh) prewarmChapter(fresh.subject, fresh.chapter, fresh.title);

  return res.status(200).json({ success: true, message: 'Your study setup is saved.', study });
}));

export default router;
