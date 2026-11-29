// The reward rules every recorded activity shares, so the XP and streak maths lives
// in one place instead of being copied into each call site.
export const XP_BY_TYPE = { video: 20, quiz: 30, assignment: 50, test: 40 };

/** One day's mission counters, without a date. */
export const EMPTY_DAY = { video: 0, quiz: 0, assignment: 0, test: 0, total: 0 };

/** `YYYY-MM-DD` in the learner's own timezone: the key the daily missions use. */
export function localDayKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** Rewards after one activity of `type` today: XP, the streak and the day's missions. */
export function awardActivity(rewards, type) {
  const today = localDayKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  // Missions reset at midnight; yesterday's counters are not today's.
  const base = rewards.daily?.date === today ? rewards.daily : { date: today, ...EMPTY_DAY };
  const streak =
    rewards.lastActive === today
      ? rewards.streak
      : rewards.lastActive === localDayKey(yesterday)
        ? rewards.streak + 1
        : 1;

  return {
    ...rewards,
    xp: rewards.xp + (XP_BY_TYPE[type] || 10),
    streak,
    lastActive: today,
    daily: { ...base, [type]: base[type] + 1, total: base.total + 1 }
  };
}
