// Data model: verse records, settings, and the persisted document.

import { addDays, daysBetween } from './dates.js';
import { pickKeyWords } from './text.js';
import { formatReference } from './reference.js';
import { randomId } from './random.js';

export const DOC_VERSION = 1;

export const LADDER = ['read', 'pick', 'bank', 'order', 'recite'];
export const LADDER_RESTART = LADDER.indexOf('bank'); // where a failed recite restarts
export const MASTERED_DAYS = 21;
export const INITIAL_EASE = 2.5;

export function defaultSettings() {
  return {
    defaultTranslation: 'ESV',
    lastTranslation: null,
    newPerDay: 2,
    sessionLength: 15,
    maxReviewsPerDay: 60,
    voiceMode: 'auto', // 'auto' | 'speech' | 'keyboard'
    voiceDetected: null, // what 'auto' found works on this device: 'speech' | 'keyboard' | null
    voiceTimeouts: 0, // consecutive 'no result' timeouts in auto mode
    quietDefault: false,
    sayReference: true, // "Say the reference" screen before content exercises
    thresholds: { got: 0.95, shaky: 0.8, learnPass: 0.9 },
    lastBackup: null,
  };
}

export function defaultStreak() {
  return { current: 0, longest: 0, freezes: 0, lastDay: null, practicedDays: [], frozenDays: [], notice: null };
}

export function defaultDoc(today) {
  return {
    version: DOC_VERSION,
    createdAt: today,
    verses: [],
    settings: defaultSettings(),
    streak: defaultStreak(),
    session: null,
    daily: { date: today, itemsDone: 0, correct: 0, sessionsDone: 0 },
    meta: { persistRequested: false },
  };
}

/**
 * Create a verse record.
 * known: skip the learning ladder. dueOffset: days until first review (known verses).
 */
export function createVerse({ ref, translation, text, keyWordIndices, known = false, today, dueOffset = 0, id }) {
  const reference = formatReference(ref);
  const base = {
    id: id || randomId(),
    reference,
    ref: { ...ref, verseEnd: ref.verseEnd || ref.verseStart },
    translation: (translation || 'ESV').toUpperCase(),
    text,
    keyWordIndices: keyWordIndices ? [...keyWordIndices] : pickKeyWords(text),
    createdAt: today,
    stage: known ? 'review' : 'learning',
    learningStep: 0,
    ease: INITIAL_EASE,
    intervalDays: known ? Math.max(1, dueOffset) : 0,
    dueDate: addDays(today, known ? dueOffset : 0),
    reps: 0,
    lapses: 0,
    lastReviewed: null,
    addressStats: { seen: 0, missed: 0 },
    history: [],
  };
  return base;
}

/** Fill in any missing fields (used by migration and import). */
export function normalizeVerse(v, today) {
  const d = createVerse({
    ref: v.ref || { book: 'Genesis', chapter: 1, verseStart: 1, verseEnd: 1 },
    translation: v.translation,
    text: v.text || '',
    keyWordIndices: Array.isArray(v.keyWordIndices) ? v.keyWordIndices : undefined,
    today: v.createdAt || today,
    id: v.id,
  });
  const out = { ...d, ...v };
  out.addressStats = { seen: 0, missed: 0, ...(v.addressStats || {}) };
  out.history = Array.isArray(v.history) ? v.history : [];
  if (!['learning', 'review'].includes(out.stage)) out.stage = 'learning';
  out.reference = formatReference(out.ref);
  return out;
}

export function isMastered(v) {
  return v.stage === 'review' && v.intervalDays >= MASTERED_DAYS;
}

/** 0..1 memory strength for the library indicator. */
export function strength(v) {
  if (v.stage === 'learning') return Math.min(0.2, (v.learningStep / LADDER.length) * 0.2);
  return Math.min(1, 0.25 + (Math.log(1 + v.intervalDays) / Math.log(1 + 60)) * 0.75);
}

/** Human status line for the library. */
export function statusText(v, today) {
  if (v.stage === 'learning') {
    return v.history.length ? 'Learning' : 'New';
  }
  const d = daysBetween(today, v.dueDate);
  if (d < 0) return 'Review overdue';
  if (d === 0) return 'Review today';
  if (d === 1) return 'Next review tomorrow';
  return `Next review in ${d} days`;
}

export function counts(verses) {
  let learning = 0;
  let reviewing = 0;
  let mastered = 0;
  for (const v of verses) {
    if (v.stage === 'learning') learning++;
    else if (isMastered(v)) mastered++;
    else reviewing++;
  }
  return { learning, reviewing, mastered, total: verses.length };
}

export function verseKey(v) {
  const r = v.ref;
  return `${r.book}|${r.chapter}|${r.verseStart}|${r.verseEnd || r.verseStart}|${(v.translation || '').toUpperCase()}`;
}
