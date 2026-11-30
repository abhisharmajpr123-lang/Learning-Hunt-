import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DAY, XP_BY_TYPE, awardActivity, localDayKey } from '../../src/lib/rewards.js';

const dayKey = offset => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return localDayKey(date);
};

const freshRewards = () => ({
  xp: 0,
  streak: 0,
  lastActive: null,
  daily: { date: null, ...EMPTY_DAY }
});

test('every activity type pays its own XP and starts a streak', () => {
  for (const [type, xp] of Object.entries(XP_BY_TYPE)) {
    const after = awardActivity(freshRewards(), type);

    assert.equal(after.xp, xp, `${type} should pay ${xp} XP`);
    assert.equal(after.streak, 1);
    assert.equal(after.lastActive, localDayKey());
    assert.equal(after.daily[type], 1);
    assert.equal(after.daily.total, 1);
  }
});

test('an unknown activity type still pays the fallback XP', () => {
  assert.equal(awardActivity(freshRewards(), 'flashcard').xp, 10);
});

test('a streak keeps counting when the last activity was yesterday', () => {
  const rewards = { ...freshRewards(), xp: 40, streak: 3, lastActive: dayKey(-1) };
  const after = awardActivity(rewards, 'video');

  assert.equal(after.streak, 4);
  assert.equal(after.xp, 60);
  assert.equal(after.lastActive, localDayKey());
});

test('a second activity today does not grow the streak again', () => {
  const rewards = { ...freshRewards(), streak: 3, lastActive: localDayKey() };
  const after = awardActivity(rewards, 'quiz');

  assert.equal(after.streak, 3);
});

test('a gap of more than a day restarts the streak at one', () => {
  const rewards = { ...freshRewards(), streak: 7, lastActive: dayKey(-2) };
  const after = awardActivity(rewards, 'test');

  assert.equal(after.streak, 1);
});

test('daily missions reset when the stored day is not today', () => {
  const rewards = {
    ...freshRewards(),
    daily: { date: dayKey(-1), video: 2, quiz: 1, assignment: 0, test: 0, total: 3 }
  };
  const after = awardActivity(rewards, 'assignment');

  assert.equal(after.daily.date, localDayKey());
  assert.equal(after.daily.assignment, 1);
  assert.equal(after.daily.video, 0);
  assert.equal(after.daily.quiz, 0);
  assert.equal(after.daily.total, 1);
});

test('activities on the same day add to the existing counters', () => {
  const rewards = {
    ...freshRewards(),
    daily: { date: localDayKey(), video: 1, quiz: 0, assignment: 0, test: 0, total: 1 }
  };
  const after = awardActivity(rewards, 'video');

  assert.equal(after.daily.video, 2);
  assert.equal(after.daily.total, 2);
});

test('the rewards passed in are not mutated', () => {
  const rewards = {
    ...freshRewards(),
    xp: 20,
    streak: 2,
    lastActive: dayKey(-1),
    daily: { date: dayKey(-1), video: 1, quiz: 0, assignment: 0, test: 0, total: 1 }
  };
  const before = JSON.parse(JSON.stringify(rewards));
  awardActivity(rewards, 'video');

  assert.deepEqual(rewards, before);
});
