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

test('hints: first letter, first-letters view, 50/50, score cap, slips text', async () => {
  const { firstLetterHint, firstLetters, optionsToRemove, capHintedScore, slipsText } = await import('../js/core/exercises.js');
  assert.equal(firstLetterHint('workmanship,'), 'w…');
  assert.equal(firstLetterHint('“Christ'), 'C…');
  assert.equal(firstLetters('For we are his workmanship, created in Christ Jesus'), 'F w a h w, c i C J');
  assert.equal(firstLetters('“Come to me,” he said.'), '“C t m,” h s.');
  const opts = ['grace', 'faith', 'mercy', 'glory'];
  for (let seed = 1; seed < 20; seed++) {
    const gone = optionsToRemove(opts, (o) => o === 'grace', seededRandom(seed));
    assert.equal(gone.length, 2);
    assert.ok(!gone.includes('grace'));
    assert.equal(new Set(gone).size, 2);
  }
  // never removes everything but the answer when only 2 options
  assert.equal(optionsToRemove(['a', 'b'], (o) => o === 'a').length, 0);
  assert.ok(capHintedScore(1, { got: 0.95, learnPass: 0.9 }) < 0.95);
  assert.ok(capHintedScore(1, { got: 0.95, learnPass: 0.9 }) >= 0.9);
  assert.ok(capHintedScore(1, { got: 0.95, learnPass: 0.9 }, { learn: true }) < 0.9);
  assert.equal(capHintedScore(0.5, { got: 0.95 }), 0.5);
  assert.equal(slipsText(1, 2), '1 slip, 2 hints');
  assert.equal(slipsText(0, 0), '');
});
