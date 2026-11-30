import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPick, buildBank, buildOrder, orderTileFits, phraseUnits, buildAddrRef, buildAddrText, generateRefs, accuracy, matchesAnswer } from '../js/core/exercises.js';
import { buildPool, pickDistractors } from '../js/core/distractors.js';
import { normalizeWord, splitWords } from '../js/core/text.js';
import { refKey, formatReference } from '../js/core/reference.js';
import { seededRandom } from '../js/core/random.js';
import { makeVerse, SAMPLE } from './helpers.js';

const verses = Object.keys(SAMPLE).map((r) => makeVerse(r));
const eph = verses[0];

test('distractors: never the correct word, no duplicates, similar length', () => {
  const pool = buildPool(verses, eph.id);
  for (let seed = 1; seed < 50; seed++) {
    const rng = seededRandom(seed);
    const d = pickDistractors('workmanship', 3, pool, rng);
    assert.equal(d.length, 3);
    assert.equal(new Set(d.map(normalizeWord)).size, 3);
    assert.ok(!d.map(normalizeWord).includes('workmanship'));
    for (const w of d) assert.ok(Math.abs(w.length - 11) <= 6, w);
  }
});

test('distractors: capitalized blanks get capitalized options', () => {
  const pool = buildPool(verses);
  const d = pickDistractors('Christ', 3, pool, seededRandom(3));
  assert.ok(d.every((w) => /^[A-Z]/.test(w)), d.join(','));
  const lower = pickDistractors('prepared', 3, pool, seededRandom(3));
  assert.ok(lower.every((w) => /^[a-z]/.test(w)), lower.join(','));
});

test('distractors respect exclusions', () => {
  const pool = buildPool([]);
  const d = pickDistractors('grace', 3, pool, seededRandom(1), ['faith', 'mercy', 'glory']);
  assert.ok(!d.some((w) => ['faith', 'mercy', 'glory', 'grace'].includes(w.toLowerCase())));
});

test('pick-a-word: ~25% of key words, at least 2, 4 unique options incl. the answer', () => {
  const pool = buildPool(verses, eph.id);
  const ex = buildPick(eph, pool, seededRandom(2));
  assert.ok(ex.blanks.length >= 2);
  assert.ok(ex.blanks.length <= Math.max(2, Math.round(eph.keyWordIndices.length * 0.25)));
  for (const b of ex.blanks) {
    assert.equal(b.options.length, 4);
    assert.ok(b.options.includes(b.answer));
    assert.equal(new Set(b.options.map(normalizeWord)).size, 4);
    assert.ok(eph.keyWordIndices.includes(b.index));
  }
  const idx = ex.blanks.map((b) => b.index);
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
});

test('word bank: all key words blanked, bank holds answers + distractors', () => {
  const ex = buildBank(eph, buildPool(verses, eph.id), seededRandom(5));
  assert.equal(ex.blanks.length, eph.keyWordIndices.length);
  const answers = ex.blanks.map((b) => normalizeWord(b.answer)).sort();
  const tileNorms = ex.tiles.map((t) => normalizeWord(t.text));
  for (const a of answers) assert.ok(tileNorms.includes(a));
  assert.ok(ex.tiles.length > ex.blanks.length);
  assert.ok(ex.tiles.length - ex.blanks.length <= 4);
});

test('word order: single-word tiles up to 18 words', () => {
  const v = makeVerse('Phil 4:13');
  const ex = buildOrder(v, buildPool(verses), seededRandom(1));
  assert.equal(ex.units.length, splitWords(v.text).length);
  assert.equal(ex.tiles.length, ex.units.length);
  assert.ok(!ex.tiles.every((t, i) => t.id === i), 'tiles should be shuffled');
});

test('word order: phrase tiles for long verses, 2–4 words, covering the verse', () => {
  const v = makeVerse('Josh 1:9');
  const words = splitWords(v.text);
  assert.ok(words.length > 18);
  const units = phraseUnits(words);
  let pos = 0;
  for (const u of units) {
    assert.equal(u.start, pos);
    pos = u.end;
    const len = u.end - u.start;
    assert.ok(len >= 2 && len <= 5, `unit length ${len}`);
  }
  assert.equal(pos, words.length);
  // most chunks are within 2–4
  assert.ok(units.filter((u) => u.end - u.start <= 4).length >= units.length - 1);
});

test('word order: rebuilding by tapping correct tiles works, identical words interchangeable, distractors rejected', () => {
  const v = makeVerse('Eph 2:10'); // "we" and "in" and "for" appear twice
  const ex = buildOrder(v, buildPool(verses), seededRandom(9), { distractors: 3 });
  assert.equal(ex.tiles.filter((t) => t.distractor).length, 3);
  const remaining = ex.tiles.slice();
  for (let pos = 0; pos < ex.units.length; pos++) {
    const fits = remaining.filter((t) => orderTileFits(ex, pos, t));
    assert.ok(fits.length >= 1);
    // pick the LAST matching tile to prove interchangeability
    remaining.splice(remaining.indexOf(fits[fits.length - 1]), 1);
  }
  assert.ok(remaining.every((t) => t.distractor));
});

test('accuracy', () => {
  assert.equal(accuracy(0, 10), 1);
  assert.equal(accuracy(2, 10), 0.8);
  assert.equal(accuracy(20, 10), 0);
});

test('matchesAnswer ignores punctuation and case', () => {
  assert.ok(matchesAnswer('workmanship', 'Workmanship,'));
  assert.ok(!matchesAnswer('works', 'word'));
});

test('address drill (a): 4 unique references including the answer', () => {
  const ex = buildAddrRef(eph, verses, seededRandom(4));
  assert.equal(ex.options.length, 4);
  assert.ok(ex.options.includes('Ephesians 2:10'));
  assert.equal(new Set(ex.options).size, 4);
});

test('address drill (a) with a tiny library generates believable references', () => {
  const small = verses.slice(0, 2);
  const ex = buildAddrRef(eph, small, seededRandom(4));
  assert.equal(ex.options.length, 4);
  assert.equal(new Set(ex.options).size, 4);
  const generated = generateRefs(eph.ref, 5, new Set(), seededRandom(1));
  for (const r of generated) {
    assert.equal(r.book, 'Ephesians');
    assert.ok(r.chapter >= 1 && r.chapter <= 6);
    assert.ok(Math.abs(r.chapter - 2) <= 3);
    assert.notEqual(refKey(r), refKey(eph.ref));
  }
});

test('address drill (b): verse openings, distinct', () => {
  const ex = buildAddrText(eph, verses, seededRandom(8));
  assert.equal(ex.options.length, 4);
  assert.ok(ex.options.some((o) => o.id === eph.id));
  assert.equal(new Set(ex.options.map((o) => o.text)).size, 4);
  assert.equal(ex.reference, formatReference(eph.ref));
  // Eph 2:10 and John 3:16 both begin "For" — openings still distinct
});
