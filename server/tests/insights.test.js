import test from 'node:test';
import assert from 'node:assert/strict';
import { insightAdvice, subjectInsights } from '../../src/lib/insights.js';

const quiz = (subject, score) => ({ id: Math.random(), type: 'quiz', subject, score });
const assignment = (subject, score) => ({ id: Math.random(), type: 'assignment', subject, score });

test('each subject averages its quiz scores and assignment marks', () => {
  const subjects = subjectInsights([
    quiz('English', 80),
    assignment('English', 90),
    quiz('Science', 50),
    { id: 9, type: 'test', subject: 'Physics', score: 76 },
    { id: 10, type: 'assignment', subject: 'Web Development', score: null },
    { id: 11, type: 'video', subject: 'Mathematics' }
  ]);

  assert.deepEqual(subjects, [
    { subject: 'English', average: 85, quizzes: 1, assignments: 1 },
    { subject: 'Science', average: 50, quizzes: 1, assignments: 0 }
  ]);
});

test('a subject below 75 is named as the one to work on', () => {
  const advice = insightAdvice(subjectInsights([quiz('Science', 50), quiz('Mathematics', 92)]));

  assert.match(advice, /Focus next on Science: 50% across 1 quiz\./);
  assert.match(advice, /Mathematics is strong at 92%/);
});

test('with nothing below 75 the advice keeps the lowest subject in rotation', () => {
  const advice = insightAdvice(
    subjectInsights([quiz('English', 86), assignment('English', 86), quiz('Mathematics', 78)])
  );

  assert.match(advice, /No subject needs rescuing: the lowest is Mathematics at 78% across 1 quiz\./);
  assert.match(advice, /Nothing is above 90% yet, and English at 86% is closest/);
});

test('a subject with no marks counts only what it has', () => {
  const advice = insightAdvice(subjectInsights([assignment('History', 60)]));
  assert.match(advice, /History: 60% across 1 assignment\./);
});

test('with no scored work the panel explains what to do first', () => {
  assert.equal(insightAdvice([]), insightAdvice(subjectInsights([])));
  assert.match(insightAdvice([]), /Attempt a quiz or submit an assignment/);
});
