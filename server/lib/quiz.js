// A quiz for the chapter a student watched: a random QUIZ_LENGTH sample of the
// chapter's questions, with the options shuffled again, so a retake is a fresh paper.
import { loadChapter, clearChapterCache, QUIZ_LENGTH } from './chapterPack.js';

function shuffle(list) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function present(pack) {
  return {
    subject: pack.subject,
    topic: pack.topic,
    source: pack.source || '',
    questions: shuffle(pack.questions)
      .slice(0, QUIZ_LENGTH)
      .map((item, position) => {
        const correct = item.answers[item.correctIndex];
        const answers = shuffle(item.answers);
        return { ...item, id: 'q' + (position + 1), answers, correctIndex: answers.indexOf(correct) };
      })
  };
}

/**
 * Null means no full quiz could be written, so the page can offer "Try again" instead
 * of showing a short or unrelated quiz.
 */
export async function getQuiz(subject, topic, lesson = '') {
  const pack = await loadChapter('quiz', subject, topic, lesson);
  if (!pack || pack.questions.length < QUIZ_LENGTH) return null;
  return present(pack);
}

export const clearQuizCache = clearChapterCache;
