// One model reply writes both the quiz and the assignment for a watched chapter, and
// both are cached together. That halves the waiting: a chapter costs one slow reply
// instead of two, and the second screen opens from the cache immediately.
import mongoose from 'mongoose';
import ChapterBank from '../models/ChapterBank.js';
import { askModel, parseJson } from './model.js';

const SYSTEM = 'You write CBSE school study material and reply with JSON only.';
const HIT_TTL = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 300;
export const QUIZ_LENGTH = 10;
// A chapter keeps a couple more questions than one attempt, so a retake can vary.
const POOL_SIZE = 12;
// A short quiz reply is topped up; an assignment is asked for once and retried on click.
const MAX_ROUNDS = 3;
const MAX_READING = 1800;

const cache = new Map();
const inFlight = new Map();

const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();

// Chapters stored before a chapter recorded its provider all say "pollinations", so
// they credit nothing rather than a service that may not have written them.
const LEGACY_SOURCE = 'https://pollinations.ai/';
const creditFor = source =>
  String(source || '') === LEGACY_SOURCE ? '' : String(source || '');

const packKey = (subject, topic, lesson) =>
  [clean(subject), clean(topic), clean(lesson)].join('|').toLowerCase();

function shuffle(list) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

/** The prompt for whichever parts of the pack are still missing. */
function promptFor(subject, topic, lesson, want) {
  const video = clean(lesson);
  // A lesson opened outside a syllabus records "YouTube lesson", which names no subject.
  const named = /^youtube\b/i.test(clean(subject)) ? '' : clean(subject);
  const lines = [
    `You are a ${named || 'school'} teacher preparing work for one chapter of a CBSE textbook.`,
    `Subject: ${named || 'General'}`,
    `Chapter: ${topic}`
  ];

  if (video && video.toLowerCase() !== clean(topic).toLowerCase()) {
    lines.push(
      `The student finished a lesson video titled: "${video}". Use it to identify the chapter above and set this work on that chapter.`
    );
  }

  if (want.questions) {
    lines.push(
      `Write ${want.questions} different multiple-choice questions about this chapter only: its events, characters, people, definitions, formulas or steps as the textbook teaches them.`
    );
    lines.push(
      'Each question: four options, exactly one correct option, plausible but clearly wrong alternatives, never "all of the above" or "none of the above", under 30 words, and a different fact, event or person in every question.'
    );
  }

  if (want.assignment) {
    lines.push(
      'Also write a study reading of 120-180 words covering the chapter’s key facts, and one task that asks the student to explain that reading in their own words in a paragraph.'
    );
    lines.push('The task must be doable by a student who watched exactly this chapter.');
  }

  const shape = {};
  if (want.questions) {
    shape.questions = [{ question: '...', options: ['...', '...', '...', '...'], answer: 0 }];
  }
  if (want.assignment) shape.assignment = { title: '...', reading: '...', task: '...' };

  lines.push(
    'Reply with JSON only, in exactly this shape:',
    JSON.stringify(shape),
    'where "answer" is the zero-based index of the correct option and "title" names the assignment and its chapter in under 12 words.'
  );
  return lines.join('\n');
}

/** Well-formed questions from a reply; anything malformed is dropped. */
function readQuestions(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.questions) ? data.questions : [];
  const questions = [];

  for (const item of list) {
    const question = clean(item?.question ?? item?.q ?? item?.text);
    const raw = Array.isArray(item?.options)
      ? item.options
      : Array.isArray(item?.answers)
        ? item.answers
        : [];
    const answers = [...new Set(raw.map(clean).filter(Boolean))];
    if (question.length < 12 || answers.length < 3 || answers.length > 5) continue;

    const choice = Number(item?.answer ?? item?.correct ?? item?.correctIndex);
    if (!Number.isInteger(choice) || choice < 0 || choice >= raw.length) continue;
    const correct = clean(raw[choice]);
    if (!answers.includes(correct)) continue;

    const shuffled = shuffle(answers);
    questions.push({ question, answers: shuffled, correctIndex: shuffled.indexOf(correct) });
  }

  return questions;
}

/** The reading and task from a reply, or null when they are not usable. */
function readAssignment(data) {
  const raw = data?.assignment && typeof data.assignment === 'object' ? data.assignment : data;
  if (!raw || typeof raw !== 'object') return null;

  const title = clean(raw.title).slice(0, 120);
  const reading = clean(raw.reading).slice(0, MAX_READING);
  const task = clean(raw.task).slice(0, 400);
  if (!title || reading.length < 60 || task.length < 20) return null;
  return { title, reading, task };
}

const databaseReady = () => mongoose.connection.readyState === 1;

async function readStored(key) {
  if (!databaseReady()) return null;
  try {
    const row = await ChapterBank.findOne({ key }).lean();
    if (!row) return null;
    return {
      questions: Array.isArray(row.questions) ? row.questions : [],
      assignment: row.assignment?.task ? row.assignment : null,
      source: creditFor(row.source)
    };
  } catch {
    // A database hiccup must not stop work the model can still write.
  }
  return null;
}

async function writeStored(key, pack) {
  if (!databaseReady()) return;
  try {
    await ChapterBank.updateOne(
      { key },
      {
        $set: {
          subject: pack.subject,
          topic: pack.topic,
          lessonTitle: pack.lessonTitle,
          questions: pack.questions,
          assignment: pack.assignment,
          source: pack.source
        }
      },
      { upsert: true }
    );
  } catch {
    // The pack is already in memory; failing to store it is not a failure.
  }
}

function getCached(key) {
  const cached = cache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.at < HIT_TTL) return cached.pack;
  cache.delete(key);
  return null;
}

function remember(key, pack) {
  if (!cache.has(key) && cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), pack });
}

/**
 * A chapter's quiz questions and assignment. `kind` is what the caller needs now;
 * the other part still comes back from the same reply so its page opens instantly.
 */
export async function loadChapter(kind, subject, topic, lesson = '') {
  const cleanSubject = clean(subject).slice(0, 60);
  const cleanTopic = clean(topic).slice(0, 120);
  const cleanLesson = clean(lesson).slice(0, 160);
  if (!cleanTopic) return null;

  const key = packKey(cleanSubject, cleanTopic, cleanLesson);
  const pack = getCached(key) || (await readStored(key)) || { questions: [], assignment: null, source: '' };
  remember(key, pack);

  const ready = p => (kind === 'quiz' ? p.questions.length >= QUIZ_LENGTH : Boolean(p.assignment));
  if (ready(pack)) return pack;

  const pending = inFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    const questions = [...pack.questions];
    const seen = new Set(questions.map(item => item.question.toLowerCase()));
    let assignment = pack.assignment;
    let source = pack.source || '';
    const rounds = kind === 'quiz' ? MAX_ROUNDS : 1;

    for (let round = 0; round < rounds; round += 1) {
      const needQuestions = kind === 'quiz' && questions.length < QUIZ_LENGTH;
      const needAssignment = kind === 'assignment' && !assignment;
      if (!needQuestions && !needAssignment) break;

      // An empty chapter is asked for both parts at once, so the other page is warm too.
      const emptyChapter = !questions.length && !assignment;
      const want = {
        questions: needQuestions
          ? questions.length
            ? QUIZ_LENGTH - questions.length
            : POOL_SIZE
          : emptyChapter
            ? POOL_SIZE
            : 0,
        assignment: needAssignment || emptyChapter
      };

      const reply = await askModel(SYSTEM, promptFor(cleanSubject, cleanTopic, cleanLesson, want));
      if (!reply) continue;
      source = reply.source || source;
      const data = parseJson(reply.text);

      for (const item of readQuestions(data)) {
        const id = item.question.toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id);
        questions.push(item);
      }
      assignment = assignment || readAssignment(data);
    }

    const drafted = {
      questions: questions.slice(0, POOL_SIZE),
      assignment,
      subject: cleanSubject,
      topic: cleanTopic,
      lessonTitle: cleanLesson,
      source
    };
    if (drafted.questions.length || drafted.assignment) {
      remember(key, drafted);
      await writeStored(key, drafted);
    }
    return drafted;
  })().finally(() => inFlight.delete(key));

  inFlight.set(key, task);
  return task;
}

// One warm-up at a time: the free model answers once every 45 seconds, so a burst of
// opened lessons must not queue up work that delays a quiz the student is waiting on.
// Only the newest request waits, so the lesson opened last is the one written next.
let warming = false;
let waiting = null;

function warmNow(subject, topic, lesson) {
  warming = true;
  loadChapter('quiz', subject, topic, lesson)
    .catch(() => {})
    .finally(() => {
      warming = false;
      const next = waiting;
      waiting = null;
      if (next) warmNow(next.subject, next.topic, next.lesson);
    });
}

/** Start writing a chapter's work in the background, so its pages open instantly. */
export function prewarmChapter(subject, topic, lesson = '') {
  if (!clean(topic)) return;
  if (warming) {
    waiting = { subject, topic, lesson };
    return;
  }
  warmNow(subject, topic, lesson);
}

export async function clearChapterCache() {
  cache.clear();
  inFlight.clear();
  if (databaseReady()) {
    try {
      await ChapterBank.deleteMany({});
    } catch {
      // Only the test helper needs an empty bank.
    }
  }
}
