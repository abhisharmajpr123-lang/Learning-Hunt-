import { Router } from 'express';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import Flashcard from '../models/Flashcard.js';
import { requireAuth } from '../middleware/auth.js';
import { canManageCourse, findCourse } from '../lib/access.js';

// Mounted at /api/flashcards — a student's own revision cards, plus teacher decks.
const router = Router();
const run = handler => (req, res, next) => handler(req, res, next).catch(next);
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const RATINGS = new Set(['easy', 'medium', 'hard']);
const NOT_FOUND = { success: false, message: 'Card not found.' };

router.use(requireAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/decks', run(async (req, res) => {
  const rows = await Flashcard.find({ owner: req.user.id }).lean();
  const decks = new Map();
  for (const row of rows) {
    const entry = decks.get(row.deck) || { deck: row.deck, subject: row.subject, cards: 0, due: 0 };
    entry.cards += 1;
    if (new Date(row.dueAt) <= new Date()) entry.due += 1;
    decks.set(row.deck, entry);
  }
  return res.status(200).json({ success: true, decks: [...decks.values()] });
}));

router.get('/', run(async (req, res) => {
  const filter = {};
  if (req.query.deck) filter.deck = String(req.query.deck).trim().slice(0, 80);
  if (req.query.shared === 'true') filter.shared = true;
  if (req.user.role === 'student' && req.query.shared !== 'true') {
    filter.$or = [{ owner: req.user.id }, { shared: true }];
  } else if (req.user.role !== 'developer') {
    filter.owner = req.user.id;
  }
  if (req.query.due === 'true') filter.dueAt = { $lte: new Date() };

  const rows = await Flashcard.find(filter).sort({ dueAt: 1 }).limit(200).lean();
  return res.status(200).json({
    success: true,
    cards: rows.map(row => ({
      id: String(row._id),
      deck: row.deck,
      subject: row.subject,
      chapter: row.chapter,
      front: row.front,
      back: row.back,
      shared: row.shared,
      owner: String(row.owner),
      dueAt: row.dueAt,
      intervalDays: row.intervalDays,
      ease: row.ease,
      reviews: row.reviews?.length || 0,
      lastReviewedAt: row.lastReviewedAt
    }))
  });
}));

router.post('/', run(async (req, res) => {
  const deck = text(req.body?.deck, 80) || 'General';
  const front = text(req.body?.front, 500);
  const back = text(req.body?.back, 2000);
  if (front.length < 2 || back.length < 2) {
    return res.status(400).json({ success: false, message: 'A card needs a front and a back.' });
  }
  const shared = Boolean(req.body?.shared) && ['teacher', 'developer'].includes(req.user.role);
  if (shared && req.body?.courseId) {
    const course = await findCourse(req.body.courseId);
    if (!course || !canManageCourse(course, req.user)) {
      return res.status(403).json({ success: false, message: 'You cannot share a deck on that course.' });
    }
  }
  const card = await Flashcard.create({
    owner: req.user.id,
    deck,
    subject: text(req.body?.subject, 80),
    chapter: text(req.body?.chapter, 120),
    front,
    back,
    shared
  });
  return res.status(201).json({ success: true, message: 'Card saved.', card: { id: String(card.id), deck: card.deck } });
}));

router.patch('/:id', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND);
  const card = await Flashcard.findById(req.params.id);
  if (!card) return res.status(404).json(NOT_FOUND);
  if (String(card.owner) !== String(req.user.id) && req.user.role !== 'developer') {
    return res.status(403).json({ success: false, message: 'You cannot edit someone else’s card.' });
  }
  if (req.body?.deck !== undefined) card.deck = text(req.body.deck, 80) || card.deck;
  if (req.body?.subject !== undefined) card.subject = text(req.body.subject, 80);
  if (req.body?.chapter !== undefined) card.chapter = text(req.body.chapter, 120);
  if (req.body?.front !== undefined) {
    const front = text(req.body.front, 500);
    if (front.length < 2) return res.status(400).json({ success: false, message: 'A card needs a front.' });
    card.front = front;
  }
  if (req.body?.back !== undefined) {
    const back = text(req.body.back, 2000);
    if (back.length < 2) return res.status(400).json({ success: false, message: 'A card needs a back.' });
    card.back = back;
  }
  if (req.body?.shared !== undefined && ['teacher', 'developer'].includes(req.user.role)) {
    card.shared = Boolean(req.body.shared);
  }
  await card.save();
  return res.status(200).json({ success: true, message: 'Card updated.' });
}));

router.delete('/:id', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND);
  const card = await Flashcard.findById(req.params.id);
  if (!card) return res.status(404).json(NOT_FOUND);
  if (String(card.owner) !== String(req.user.id) && req.user.role !== 'developer') {
    return res.status(403).json({ success: false, message: 'You cannot delete someone else’s card.' });
  }
  await card.deleteOne();
  return res.status(204).end();
}));

// Deterministic spaced repetition: easy grows the gap, medium keeps it steady, hard resets it.
router.post('/:id/review', run(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND);
  const rating = RATINGS.has(req.body?.rating) ? req.body.rating : 'medium';
  const card = await Flashcard.findById(req.params.id);
  if (!card) return res.status(404).json(NOT_FOUND);
  const canReview = String(card.owner) === String(req.user.id) || card.shared;
  if (!canReview) return res.status(403).json({ success: false, message: 'You cannot review this card.' });

  let interval = card.intervalDays || 1;
  let ease = card.ease || 2.5;
  if (rating === 'easy') {
    interval = Math.round(interval * ease);
    ease = Math.min(3, ease + 0.1);
  } else if (rating === 'medium') {
    interval = Math.round(interval * 1.3);
    ease = Math.max(1.3, ease - 0.05);
  } else {
    interval = 1;
    ease = Math.max(1.3, ease - 0.2);
  }
  interval = Math.max(1, Math.min(365, interval));

  card.ease = ease;
  card.intervalDays = interval;
  card.lastReviewedAt = new Date();
  card.dueAt = new Date(Date.now() + interval * 86400000);
  card.reviews.push({ rating, reviewedAt: new Date(), intervalDays: interval });
  if (card.reviews.length > 50) card.reviews = card.reviews.slice(-50);
  await card.save();

  return res.status(200).json({
    success: true,
    message: `Next review in ${interval} day${interval === 1 ? '' : 's'}.`,
    card: {
      id: String(card.id),
      dueAt: card.dueAt,
      intervalDays: card.intervalDays,
      ease: card.ease
    }
  });
}));

export default router;
