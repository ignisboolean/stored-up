import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGrade, applyLearningStep, MAX_INTERVAL } from '../js/core/scheduler.js';
import { LADDER_RESTART } from '../js/core/model.js';
import { makeVerse, TODAY } from './helpers.js';

const noFuzz = () => 0.5; // rng 0.5 -> factor exactly 1.0

const review = (o) => makeVerse('Eph 2:10', { stage: 'review', ease: 2.5, intervalDays: 1, ...o });

test('Got it: short intervals jump to 3 days', () => {
  const v = applyGrade(review({ intervalDays: 1 }), 'got', { today: TODAY, score: 0.97, rng: noFuzz });
  assert.equal(v.intervalDays, 3);
  assert.equal(v.dueDate, '2026-12-03');
  assert.equal(v.ease, 2.5);
  assert.equal(v.reps, 1);
  assert.equal(v.lastReviewed, TODAY);
  assert.deepEqual(v.history.at(-1), { date: TODAY, exercise: 'recite', score: 0.97, grade: 'got' });
});

test('Got it: interval × ease, +0.05 ease on a perfect score', () => {
  const v = applyGrade(review({ intervalDays: 4 }), 'got', { today: TODAY, score: 1, rng: noFuzz });
  assert.equal(v.intervalDays, 10);
  assert.equal(v.ease, 2.55);
});

test('Shaky: ×1.2, at least 1, ease −0.15', () => {
  const v = applyGrade(review({ intervalDays: 10 }), 'shaky', { today: TODAY, score: 0.85, rng: noFuzz });
  assert.equal(v.intervalDays, 12);
  assert.equal(v.ease, 2.35);
  const w = applyGrade(review({ intervalDays: 0 }), 'shaky', { today: TODAY, rng: noFuzz });
  assert.equal(w.intervalDays, 1);
});

test('Missed: interval 1, ease −0.2, lapse counted', () => {
  const v = applyGrade(review({ intervalDays: 30 }), 'missed', { today: TODAY, score: 0.4, rng: noFuzz });
  assert.equal(v.intervalDays, 1);
  assert.equal(v.ease, 2.3);
  assert.equal(v.lapses, 1);
  assert.equal(v.dueDate, '2026-12-01');
});

test('ease is clamped to [1.3, 3.0]', () => {
  let v = review({ ease: 1.35 });
  v = applyGrade(v, 'missed', { today: TODAY, rng: noFuzz });
  assert.equal(v.ease, 1.3);
  let w = review({ ease: 2.98, intervalDays: 3 });
  w = applyGrade(w, 'got', { today: TODAY, score: 1, rng: noFuzz });
  assert.equal(w.ease, 3.0);
});

test('fuzz: ±10% on intervals of 4+ days, none below', () => {
  const lo = applyGrade(review({ intervalDays: 20, ease: 2 }), 'got', { today: TODAY, rng: () => 0 });
  const hi = applyGrade(review({ intervalDays: 20, ease: 2 }), 'got', { today: TODAY, rng: () => 0.999999 });
  assert.equal(lo.intervalDays, 36); // 40 * 0.9
  assert.equal(hi.intervalDays, 44); // 40 * 1.1
  const small = applyGrade(review({ intervalDays: 1 }), 'got', { today: TODAY, rng: () => 0 });
  assert.equal(small.intervalDays, 3);
});

test('interval capped at 180 days', () => {
  const v = applyGrade(review({ intervalDays: 150, ease: 3 }), 'got', { today: TODAY, rng: noFuzz });
  assert.equal(v.intervalDays, MAX_INTERVAL);
});

test('extra practice only reschedules on Missed', () => {
  const base = review({ intervalDays: 20, dueDate: '2026-12-20' });
  const got = applyGrade(base, 'got', { today: TODAY, score: 1, mode: 'extra', exercise: 'recite' });
  assert.equal(got.intervalDays, 20);
  assert.equal(got.dueDate, '2026-12-20');
  assert.equal(got.history.length, 1);
  const missed = applyGrade(base, 'missed', { today: TODAY, mode: 'extra', rng: noFuzz });
  assert.equal(missed.dueDate, '2026-12-01');
});

test('learning ladder: steps advance, recite >= 90% graduates with 1 day', () => {
  let v = makeVerse('Eph 2:10');
  assert.equal(v.stage, 'learning');
  for (const step of ['read', 'pick', 'bank', 'order']) v = applyLearningStep(v, step, { today: TODAY });
  assert.equal(v.learningStep, 4);
  v = applyLearningStep(v, 'recite', { today: TODAY, score: 0.92 });
  assert.equal(v.stage, 'review');
  assert.equal(v.intervalDays, 1);
  assert.equal(v.dueDate, '2026-12-01');
  assert.equal(v.history.at(-1).grade, 'got');
});

test('learning ladder: failed recite restarts at Word bank tomorrow', () => {
  let v = makeVerse('Eph 2:10', { learningStep: 4 });
  v = applyLearningStep(v, 'recite', { today: TODAY, score: 0.7 });
  assert.equal(v.stage, 'learning');
  assert.equal(v.learningStep, LADDER_RESTART);
  assert.equal(v.dueDate, '2026-12-01');
});
