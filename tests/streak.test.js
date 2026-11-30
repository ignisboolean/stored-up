import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordPracticeDay, reconcileStreak, displayStreak, recomputeStreak } from '../js/core/streak.js';
import { defaultStreak } from '../js/core/model.js';
import { addDays } from '../js/core/dates.js';

const D0 = '2026-11-01';

function practice(days) {
  let s = defaultStreak();
  for (const d of days) s = recordPracticeDay(s, d).streak;
  return s;
}

test('consecutive days increase the streak; same day counts once', () => {
  let s = defaultStreak();
  let r = recordPracticeDay(s, D0);
  assert.equal(r.streak.current, 1);
  assert.equal(r.increased, true);
  r = recordPracticeDay(r.streak, D0);
  assert.equal(r.streak.current, 1);
  assert.equal(r.increased, false);
  r = recordPracticeDay(r.streak, addDays(D0, 1));
  assert.equal(r.streak.current, 2);
  assert.equal(r.streak.longest, 2);
  assert.deepEqual(r.streak.practicedDays, [D0, addDays(D0, 1)]);
});

test('a missed day without freezes resets to 1', () => {
  const s = practice([D0, addDays(D0, 1), addDays(D0, 3)]);
  assert.equal(s.current, 1);
  assert.equal(s.longest, 2);
});

test('earn a freeze every 7 days, max 2', () => {
  const days = Array.from({ length: 21 }, (_, i) => addDays(D0, i));
  let s = defaultStreak();
  const earned = [];
  for (const d of days) {
    const r = recordPracticeDay(s, d);
    if (r.earnedFreeze) earned.push(r.streak.current);
    s = r.streak;
  }
  assert.deepEqual(earned, [7, 14]);
  assert.equal(s.freezes, 2);
  assert.equal(s.current, 21);
});

test('a freeze covers a missed day automatically and leaves a notice', () => {
  const days = Array.from({ length: 7 }, (_, i) => addDays(D0, i)); // ends 11-07, 1 freeze
  let s = practice(days);
  assert.equal(s.freezes, 1);
  // skip 11-08, open the app on 11-09
  s = reconcileStreak(s, '2026-11-09');
  assert.equal(s.freezes, 0);
  assert.equal(s.current, 7);
  assert.deepEqual(s.frozenDays, ['2026-11-08']);
  assert.equal(s.notice.type, 'freezeUsed');
  const r = recordPracticeDay(s, '2026-11-09');
  assert.equal(r.streak.current, 8);
});

test('not enough freezes: streak lost, freezes kept', () => {
  let s = practice(Array.from({ length: 7 }, (_, i) => addDays(D0, i)));
  s = reconcileStreak(s, '2026-11-11'); // missed 8, 9, 10 with 1 freeze
  assert.equal(s.current, 0);
  assert.equal(s.freezes, 1);
  assert.equal(s.notice.type, 'streakLost');
  assert.equal(recordPracticeDay(s, '2026-11-11').streak.current, 1);
});

test('displayStreak shows yesterday’s streak until the day is missed', () => {
  const s = practice([D0, addDays(D0, 1)]);
  assert.equal(displayStreak(s, addDays(D0, 2)), 2);
  assert.equal(displayStreak(s, addDays(D0, 3)), 0);
});

test('recomputeStreak from day lists', () => {
  const s = recomputeStreak(['2026-11-01', '2026-11-02', '2026-11-04', '2026-11-05', '2026-11-06'], ['2026-11-03'], 1, '2026-11-07');
  assert.equal(s.current, 6);
  assert.equal(s.longest, 6);
  assert.equal(s.lastDay, '2026-11-06');
  const t = recomputeStreak(['2026-11-01'], [], 0, '2026-11-07');
  assert.equal(t.current, 0);
  assert.equal(t.longest, 1);
});
