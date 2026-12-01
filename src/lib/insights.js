// Topic insights on the student overview: what the quiz scores and assignment marks
// say about each subject, and what to do about it. Kept out of the page so it is
// testable on its own.

export const countOf = (count, one, many) => count + ' ' + (count === 1 ? one : many);

const isScored = item =>
  typeof item?.score === 'number' &&
  Boolean(item.subject) &&
  (item.type === 'quiz' || item.type === 'assignment');

const work = item =>
  [
    item.quizzes ? countOf(item.quizzes, 'quiz', 'quizzes') : '',
    item.assignments ? countOf(item.assignments, 'assignment', 'assignments') : ''
  ]
    .filter(Boolean)
    .join(' and ');

/**
 * Each subject's average across its quiz scores and assignment marks (both arrive as
 * percentages), highest first. Only the two kinds of work the student is marked on
 * count; demo rows without a score are ignored.
 */
export function subjectInsights(activities = []) {
  const scored = activities.filter(isScored);
  return [...new Set(scored.map(item => item.subject))]
    .map(subject => {
      const rows = scored.filter(item => item.subject === subject);
      return {
        subject,
        average: Math.round(rows.reduce((sum, item) => sum + item.score, 0) / rows.length),
        quizzes: rows.filter(item => item.type === 'quiz').length,
        assignments: rows.filter(item => item.type === 'assignment').length
      };
    })
    .sort((a, b) => b.average - a.average);
}

/** The instruction above the columns: which subject to work on, which one is strong. */
export function insightAdvice(subjects = []) {
  if (!subjects.length) {
    return 'Attempt a quiz or submit an assignment, and this panel will name the subject that needs attention next.';
  }

  const weakest = subjects.reduce((low, item) => (item.average < low.average ? item : low));
  const strongest = subjects[0];

  const first =
    weakest.average < 75
      ? `Focus next on ${weakest.subject}: ${weakest.average}% across ${work(weakest)}. Retake its quiz and submit the assignment before moving on.`
      : `No subject needs rescuing: the lowest is ${weakest.subject} at ${weakest.average}% across ${work(weakest)}. One more quiz there lifts it.`;
  const second =
    strongest.average >= 90
      ? `${strongest.subject} is strong at ${strongest.average}% — keep it warm with a fresh quiz rather than more reading.`
      : `Nothing is above 90% yet, and ${strongest.subject} at ${strongest.average}% is closest — a retake is the quickest way up.`;

  return `${first} ${second}`;
}
