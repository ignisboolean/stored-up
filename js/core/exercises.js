// Pure builders for exercise content. The UI renders these and reports
// errors; nothing here touches the DOM.

import { splitWords, coreOf, splitCore, normalizeWord, pickKeyWords, opening } from './text.js';
import { pickDistractors } from './distractors.js';
import { shuffle } from './random.js';
import { formatReference, refKey } from './reference.js';
import { bookByName } from './books.js';

export const WORD_TILE_LIMIT = 18; // up to this many words: single-word tiles

function keyIndices(verse) {
  const words = splitWords(verse.text);
  let keys = (verse.keyWordIndices || []).filter((i) => i >= 0 && i < words.length && normalizeWord(words[i]));
  if (keys.length < 2) keys = pickKeyWords(verse.text);
  return keys;
}

/** Pick-a-word (light): ~25% of key words blanked (at least 2), 4 options each. */
export function buildPick(verse, pool, rng = Math.random) {
  const words = splitWords(verse.text);
  const keys = keyIndices(verse);
  const n = Math.min(keys.length, Math.max(2, Math.round(keys.length * 0.25)));
  const chosen = shuffle(keys, rng).slice(0, n).sort((a, b) => a - b);
  const blanks = chosen.map((index) => {
    const answer = coreOf(words[index]);
    const distractors = pickDistractors(answer, 3, pool, rng);
    return { index, answer, options: shuffle([answer, ...distractors], rng) };
  });
  return { type: 'pick', words, blanks };
}

/** Word bank: every key word blanked; one shared bank with a few distractors. */
export function buildBank(verse, pool, rng = Math.random) {
  const words = splitWords(verse.text);
  const keys = keyIndices(verse);
  const blanks = keys.map((index) => ({ index, answer: coreOf(words[index]) }));
  const answers = blanks.map((b) => b.answer);
  const count = Math.min(4, Math.max(2, Math.round(keys.length / 3)));
  const distractors = [];
  for (let k = 0; k < count; k++) {
    const like = answers[Math.floor(rng() * answers.length)];
    const [d] = pickDistractors(like, 1, pool, rng, [...answers, ...distractors]);
    if (d) distractors.push(d);
  }
  const tiles = shuffle([...answers, ...distractors], rng).map((text, id) => ({ id, text }));
  return { type: 'bank', words, blanks, tiles };
}

/** Is `text` an acceptable answer for this blank? (identical words are interchangeable) */
export function matchesAnswer(answer, text) {
  return normalizeWord(answer) === normalizeWord(text);
}

const ENDS_PHRASE = /[,;:.!?—–)"”’]$/;

/** Split long verses into phrase units: at punctuation, then chunks of 2–4 words. */
export function phraseUnits(words) {
  const segments = [];
  let cur = [];
  words.forEach((w, i) => {
    cur.push(i);
    if (ENDS_PHRASE.test(w)) {
      segments.push(cur);
      cur = [];
    }
  });
  if (cur.length) segments.push(cur);

  let chunks = [];
  for (const seg of segments) {
    const L = seg.length;
    if (L <= 4) {
      chunks.push(seg);
      continue;
    }
    const c = Math.ceil(L / 3);
    const base = Math.floor(L / c);
    let extra = L % c;
    let pos = 0;
    for (let k = 0; k < c; k++) {
      const size = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      chunks.push(seg.slice(pos, pos + size));
      pos += size;
    }
  }
  // Merge single-word chunks into a neighbour so tiles are 2–4 words.
  for (let i = 0; i < chunks.length; i++) {
    if (chunks.length > 1 && chunks[i].length === 1) {
      const prev = chunks[i - 1];
      const next = chunks[i + 1];
      if (prev && (prev.length < 4 || !next || next.length >= 4)) {
        prev.push(...chunks[i]);
      } else {
        next.unshift(...chunks[i]);
      }
      chunks.splice(i, 1);
      i--;
    }
  }
  return chunks.map((idx) => ({ start: idx[0], end: idx[idx.length - 1] + 1 }));
}

function unitLabel(words, u) {
  return words
    .slice(u.start, u.end)
    .join(' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

const unitNorm = (words, u) => words.slice(u.start, u.end).map(normalizeWord).filter(Boolean).join(' ');

/**
 * Word order: the verse as shuffled tiles to tap in order.
 * opts.distractors: number of extra wrong tiles (0–3).
 */
export function buildOrder(verse, pool, rng = Math.random, { distractors = 0 } = {}) {
  const words = splitWords(verse.text);
  const units =
    words.length <= WORD_TILE_LIMIT ? words.map((_, i) => ({ start: i, end: i + 1 })) : phraseUnits(words);
  const tiles = units.map((u, i) => ({ id: i, label: unitLabel(words, u) || words[u.start], norm: unitNorm(words, u), distractor: false }));
  if (distractors > 0) {
    const labels = tiles.map((t) => t.label);
    const like = () => coreOf(words[Math.floor(rng() * words.length)]);
    const extra = [];
    for (let k = 0; k < distractors; k++) {
      const [d] = pickDistractors(like(), 1, pool, rng, [...labels, ...extra]);
      if (d) extra.push(d);
    }
    extra.forEach((d, k) => tiles.push({ id: units.length + k, label: d, norm: normalizeWord(d), distractor: true }));
  }
  let shuffled = shuffle(tiles, rng);
  // Avoid presenting the tiles already in the right order.
  for (let tries = 0; tries < 5 && units.length > 2 && shuffled.every((t, i) => t.id === i); tries++) {
    shuffled = shuffle(tiles, rng);
  }
  return { type: 'order', words, units: units.map((u) => ({ ...u, norm: unitNorm(words, u) })), tiles: shuffled, distractors };
}

/** Is `tile` correct as the next unit (index `pos`)? Identical text is interchangeable. */
export function orderTileFits(ex, pos, tile) {
  return !tile.distractor && pos < ex.units.length && ex.units[pos].norm === tile.norm;
}

/** accuracy = 1 − errors ÷ items, clamped to [0, 1] */
export function accuracy(errors, items) {
  if (!items) return 1;
  return Math.max(0, Math.min(1, 1 - errors / items));
}

/** Believable fake references: same book, nearby chapters. */
export function generateRefs(ref, n, excludeKeys = new Set(), rng = Math.random) {
  const book = bookByName(ref.book);
  const chapters = book ? book.chapters : ref.chapter + 3;
  const len = (ref.verseEnd || ref.verseStart) - ref.verseStart;
  const out = [];
  const seen = new Set([refKey(ref), ...excludeKeys]);
  for (let tries = 0; out.length < n && tries < 200; tries++) {
    let chapter = ref.chapter;
    if (chapters > 1 && (rng() < 0.7 || tries > 100)) {
      chapter = ref.chapter + Math.round((rng() * 2 - 1) * 3);
      chapter = Math.min(chapters, Math.max(1, chapter));
    }
    const delta = Math.round((rng() * 2 - 1) * 6);
    const verseStart = Math.max(1, ref.verseStart + delta);
    const r = { book: ref.book, chapter, verseStart, verseEnd: verseStart + len };
    const k = refKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

/** Address drill (a): show the text, pick the reference from 4 options. */
export function buildAddrRef(target, verses, rng = Math.random) {
  const answer = formatReference(target.ref);
  const others = [];
  const seen = new Set([answer]);
  for (const v of shuffle(verses, rng)) {
    if (v.id === target.id) continue;
    const r = formatReference(v.ref);
    if (seen.has(r)) continue;
    seen.add(r);
    others.push(r);
    if (others.length === 3) break;
  }
  if (others.length < 3) {
    const keys = new Set(verses.map((v) => refKey(v.ref)));
    for (const r of generateRefs(target.ref, 3 - others.length, keys, rng)) others.push(formatReference(r));
  }
  return { type: 'addrRef', verseId: target.id, text: target.text, answer, options: shuffle([answer, ...others], rng) };
}

/** Address drill (b): show the reference, pick the text from 3–4 verse openings. */
export function buildAddrText(target, verses, rng = Math.random, { options: count = 4 } = {}) {
  const pool = shuffle(
    verses.filter((v) => v.id !== target.id && normalizeWord(v.text) !== normalizeWord(target.text)),
    rng,
  ).slice(0, count - 1);
  const chosen = [target, ...pool];
  // Lengthen openings until they're all distinct.
  let n = 6;
  let openings;
  for (; n < 40; n += 2) {
    openings = chosen.map((v) => opening(v.text, n));
    if (new Set(openings.map(normalizeWord)).size === openings.length) break;
  }
  const opts = chosen.map((v, i) => ({ id: v.id, text: openings[i] }));
  return { type: 'addrText', verseId: target.id, reference: formatReference(target.ref), answerId: target.id, options: shuffle(opts, rng) };
}

// ---------- hints ----------

/** Cost of one hint, in slips (errors). */
export const HINT_COST = 0.5;

/** "workmanship" -> "w…" (keeps a leading capital). */
export function firstLetterHint(word) {
  const core = coreOf(word);
  const m = /[\p{L}\p{N}]/u.exec(core);
  return m ? `${m[0]}…` : '…';
}

/**
 * First-letter view of a verse: each word becomes its first letter, keeping
 * punctuation. "For we are his workmanship, created" -> "F w a h w, c"
 */
export function firstLetters(text) {
  return splitWords(text)
    .map((w) => {
      const { pre, core, post } = splitCore(w);
      const m = /[\p{L}\p{N}]/u.exec(core);
      return m ? `${pre}${m[0]}${post}` : w;
    })
    .join(' ');
}

/** 50/50: which two wrong options to remove. Returns the options to remove. */
export function optionsToRemove(options, isAnswer, rng = Math.random, count = 2) {
  const wrong = options.filter((o) => !isAnswer(o));
  return shuffle(wrong, rng).slice(0, Math.min(count, Math.max(0, wrong.length - 1)));
}

/**
 * A recitation done with the first-letters hint can't count as "Got it" in a
 * review, and can't pass the learning step for a new verse.
 */
export function capHintedScore(score, thresholds, { learn = false } = {}) {
  const limit = learn ? thresholds.learnPass : thresholds.got;
  return Math.min(score, Math.max(0, limit - 0.001));
}

/** Summary like "1 slip, 2 hints" (empty when neither). */
export function slipsText(slips, hints) {
  const parts = [];
  if (slips) parts.push(`${slips} slip${slips === 1 ? '' : 's'}`);
  if (hints) parts.push(`${hints} hint${hints === 1 ? '' : 's'}`);
  return parts.join(', ');
}
