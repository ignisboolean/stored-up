// Spaced repetition with three grades: 'missed' | 'shaky' | 'got'.

import { addDays } from './dates.js';
import { LADDER, LADDER_RESTART } from './model.js';

export const MIN_EASE = 1.3;
export const MAX_EASE = 3.0;
export const MAX_INTERVAL = 180;

const clampEase = (e) => Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, e)) * 100) / 100;

function fuzz(interval, rng) {
  if (interval < 4) return interval;
  const f = 1 + (rng() * 0.2 - 0.1); // ±10%
  return Math.max(1, Math.round(interval * f));
}

function withHistory(v, entry) {
  return { ...v, history: [...(v.history || []), entry] };
}

/**
 * Apply a review grade. Returns a new verse object.
 * opts: { today, score, exercise, rng, mode: 'review' | 'extra' }
 * In 'extra' mode the schedule only changes on 'missed' (due tomorrow).
 */
export function applyGrade(verse, grade, { today, score = null, exercise = 'recite', rng = Math.random, mode = 'review', extra = {} } = {}) {
  let v = withHistory(verse, { date: today, exercise, score, grade, ...extra });
  v.lastReviewed = today;
  v.reps = (v.reps || 0) + 1;

  if (mode === 'extra' && grade !== 'missed') return v;

  let interval = v.intervalDays || 0;
  let ease = v.ease || 2.5;
  if (grade === 'got') {
    interval = interval < 3 ? 3 : Math.round(interval * ease);
    if (score === 1) ease += 0.05;
  } else if (grade === 'shaky') {
    interval = Math.max(1, Math.round(interval * 1.2));
    ease -= 0.15;
  } else {
    interval = 1;
    ease -= 0.2;
    v.lapses = (v.lapses || 0) + 1;
  }
  interval = Math.min(MAX_INTERVAL, fuzz(interval, rng));
  v.ease = clampEase(ease);
  v.intervalDays = interval;
  v.dueDate = addDays(today, interval);
  v.stage = 'review';
  return v;
}

/**
 * Record a finished learning-ladder step.
 * Recite (or its quiet substitute) at >= learnPass moves the verse into review
 * with a 1-day interval; below that it stays in learning and restarts at Word bank tomorrow.
 */
export function applyLearningStep(verse, step, { today, score = null, errors = 0, learnPass = 0.9, exercise } = {}) {
  const stepIndex = LADDER.indexOf(step);
  let v = withHistory(verse, { date: today, exercise: exercise || step, score, grade: null, errors });
  if (step !== 'recite') {
    v.learningStep = Math.max(v.learningStep || 0, stepIndex + 1);
    return v;
  }
  v.lastReviewed = today;
  v.reps = (v.reps || 0) + 1;
  if (score !== null && score >= learnPass) {
    v.stage = 'review';
    v.learningStep = 0;
    v.intervalDays = 1;
    v.dueDate = addDays(today, 1);
    v.history[v.history.length - 1].grade = 'got';
  } else {
    v.stage = 'learning';
    v.learningStep = LADDER_RESTART;
    v.dueDate = addDays(today, 1);
    v.history[v.history.length - 1].grade = 'missed';
  }
  return v;
}

/** Record a practice-only entry (repeat items, extra non-graded) without scheduling. */
export function recordPractice(verse, { today, exercise, score = null, grade = null, extra = {} }) {
  return withHistory(verse, { date: today, exercise, score, grade, ...extra });
}

/** Overdue ratio: how late a review is relative to its interval. */
export function overdueRatio(v, today, daysBetweenFn) {
  const late = daysBetweenFn(v.dueDate, today);
  return late / Math.max(1, v.intervalDays || 1);
}
