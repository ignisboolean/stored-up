// Daily streak with freezes.
// A day counts when at least one session is finished.
// Earn 1 freeze per 7 days in a row (hold at most 2). Freezes are used
// automatically to cover missed days; if there aren't enough to cover the
// whole gap the streak resets and the freezes are kept.

import { addDays, daysBetween } from './dates.js';
import { defaultStreak } from './model.js';

export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7;

const uniqSorted = (arr) => [...new Set(arr)].sort();

/**
 * Bring the streak up to date for `today` (call on app open and before recording).
 * Missed days strictly between lastDay and today are covered by freezes if possible.
 * Sets streak.notice when freezes were used.
 */
export function reconcileStreak(streak, today) {
  const s = { ...defaultStreak(), ...streak };
  if (!s.lastDay || s.current === 0) return s;
  const missed = daysBetween(s.lastDay, today) - 1;
  if (missed <= 0) return s;
  if (s.freezes >= missed) {
    const days = [];
    for (let i = 1; i <= missed; i++) days.push(addDays(s.lastDay, i));
    return {
      ...s,
      freezes: s.freezes - missed,
      frozenDays: uniqSorted([...s.frozenDays, ...days]),
      lastDay: addDays(today, -1),
      notice: { type: 'freezeUsed', days, date: today },
    };
  }
  return { ...s, current: 0, notice: { type: 'streakLost', previous: s.current, date: today } };
}

/** Record a finished session today. Returns { streak, increased, earnedFreeze }. */
export function recordPracticeDay(streak, today) {
  let s = reconcileStreak(streak, today);
  if (s.lastDay === today) return { streak: s, increased: false, earnedFreeze: false };
  const continues = s.lastDay && s.current > 0 && daysBetween(s.lastDay, today) === 1;
  const current = continues ? s.current + 1 : 1;
  let freezes = s.freezes;
  let earnedFreeze = false;
  if (current % FREEZE_EVERY === 0 && freezes < MAX_FREEZES) {
    freezes++;
    earnedFreeze = true;
  }
  s = {
    ...s,
    current,
    longest: Math.max(s.longest, current),
    freezes,
    lastDay: today,
    practicedDays: uniqSorted([...s.practicedDays, today]),
  };
  return { streak: s, increased: true, earnedFreeze };
}

/** The streak number to show (0 if broken and not yet reconciled). */
export function displayStreak(streak, today) {
  return reconcileStreak(streak, today).current;
}

export function practicedToday(streak, today) {
  return streak.lastDay === today && streak.practicedDays.includes(today);
}

/**
 * Recompute current/longest from day lists (used when merging backups).
 */
export function recomputeStreak(practicedDays, frozenDays, freezes, today) {
  const covered = new Set([...practicedDays, ...frozenDays]);
  const sorted = [...covered].sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of sorted) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  let current = 0;
  let lastDay = null;
  let cursor = covered.has(today) ? today : addDays(today, -1);
  if (covered.has(cursor)) {
    lastDay = cursor;
    while (covered.has(cursor)) {
      current++;
      cursor = addDays(cursor, -1);
    }
  } else if (sorted.length) {
    lastDay = sorted[sorted.length - 1];
  }
  return {
    ...defaultStreak(),
    current,
    longest,
    freezes: Math.min(MAX_FREEZES, freezes),
    lastDay,
    practicedDays: uniqSorted(practicedDays),
    frozenDays: uniqSorted(frozenDays),
  };
}
