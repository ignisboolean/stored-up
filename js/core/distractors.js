// Distractor words for pick-a-word, word bank and word order exercises.

import { COMMON_WORDS } from './words.js';
import { normalizeWord, splitWords, coreOf } from './text.js';

const isCap = (w) => /^\p{Lu}/u.test(w);

/**
 * Build the candidate pool: key words of the other verses + common scripture words.
 * Returns [{ word, norm, cap }] unique by normalized form.
 */
export function buildPool(verses = [], excludeVerseId = null) {
  const seen = new Set();
  const pool = [];
  const add = (word) => {
    const w = word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    const norm = normalizeWord(w);
    if (!norm || norm.length < 2 || seen.has(norm) || /\d/.test(norm)) return;
    seen.add(norm);
    pool.push({ word: w, norm, cap: isCap(w) });
  };
  for (const v of verses) {
    if (v.id === excludeVerseId) continue;
    const words = splitWords(v.text);
    for (const i of v.keyWordIndices || []) if (words[i]) add(coreOf(words[i]));
  }
  for (const w of COMMON_WORDS) add(w);
  return pool;
}

/**
 * Choose `count` distractors for `correct`.
 * Never identical (normalized) to the correct word or anything in `exclude`; no duplicates.
 * Prefers similar length and matching capitalization.
 */
export function pickDistractors(correct, count, pool, rng = Math.random, exclude = []) {
  const target = normalizeWord(correct);
  const wantCap = isCap(correct);
  const banned = new Set([target, ...exclude.map(normalizeWord)]);
  const scored = [];
  for (const p of pool) {
    if (banned.has(p.norm)) continue;
    const lenDiff = Math.abs(p.norm.length - target.length);
    const capPenalty = p.cap === wantCap ? 0 : 3;
    scored.push({ p, score: lenDiff + capPenalty + rng() * 2.5 });
  }
  scored.sort((a, b) => a.score - b.score);
  const out = [];
  const used = new Set();
  for (const { p } of scored) {
    if (out.length >= count) break;
    if (used.has(p.norm)) continue;
    used.add(p.norm);
    // A lowercase word offered in a capitalized slot (sentence start) gets capitalized to match.
    let word = p.word;
    if (wantCap && !p.cap) word = word[0].toUpperCase() + word.slice(1);
    out.push(word);
  }
  return out;
}
