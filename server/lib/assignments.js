// The assignment for the chapter a lesson's video covered. It is written in the same
// model reply as that chapter's quiz, so opening the assignment after the quiz (or the
// other way round) costs no extra waiting.
import { loadChapter, clearChapterCache } from './chapterPack.js';

const SOURCE = 'https://pollinations.ai/';

const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();

/** Null means no brief could be written, so the page can say so and offer a retry. */
export async function getAssignment(subject, topic, lessonTitle = '') {
  const pack = await loadChapter('assignment', subject, topic, lessonTitle);
  if (!pack?.assignment) return null;

  return {
    subject: clean(subject).slice(0, 60),
    topic: clean(topic).slice(0, 120),
    lessonTitle: clean(lessonTitle).slice(0, 120),
    ...pack.assignment,
    source: SOURCE
  };
}

export const clearAssignmentCache = clearChapterCache;
