import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterFor } from '../../src/lib/chapter.js';

// The matcher lives in the client lib because the unit page is what sees the video list.
const ENGLISH_10 = [
  'A Letter to God',
  'Nelson Mandela — Long Walk to Freedom',
  'Glimpses of India',
  'Mijbil the Otter',
  'The Proposal'
];

test('a lesson title names its chapter', () => {
  assert.equal(
    chapterFor('A Letter to God Class 10 (Animation) | Chapter 1 | Full Chapter | CBSE | NCERT', ENGLISH_10),
    'A Letter to God'
  );
  assert.equal(
    chapterFor('The Proposal | Class 10th Chapter 11 | Summary/Long Questions/Answers', ENGLISH_10),
    'The Proposal'
  );
  assert.equal(
    chapterFor('Glimpses of India Class 10 | A Baker from Goa/Coorg/Tea from Assam | Chapter 7', ENGLISH_10),
    'Glimpses of India'
  );
  assert.equal(chapterFor('Mijbil the Otter Class 10 Animation', ENGLISH_10), 'Mijbil the Otter');
});

test('a title that names no chapter matches none', () => {
  assert.equal(chapterFor('Class 10 English Chapter 1 Full Explanation in Hindi', ENGLISH_10), '');
  assert.equal(chapterFor('', ENGLISH_10), '');
  assert.equal(chapterFor('A Letter to God', []), '');
  assert.equal(chapterFor(undefined, undefined), '');
});

test('the chapter with the most of its words in the title wins', () => {
  const chapters = ['Stories about Flying', 'Flying High', 'The Last Leaf'];
  // "Stories" is absent, but "flying" is in two chapters; the closer one wins.
  assert.equal(chapterFor('Flying High Class 10 Animation', chapters), 'Flying High');
});
