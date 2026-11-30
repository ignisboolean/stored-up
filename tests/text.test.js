import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPastedText, pickKeyWords, splitWords, normalizeWord, splitCore, opening } from '../js/core/text.js';
import { parseReference } from '../js/core/reference.js';

const EPH = 'For we are his workmanship, created in Christ Jesus for good works, which God prepared beforehand, that we should walk in them.';

test('normalizeWord', () => {
  assert.equal(normalizeWord('Lord’s,'), 'lords');
  assert.equal(normalizeWord("Lord's"), 'lords');
  assert.equal(normalizeWord('“For'), 'for');
  assert.equal(normalizeWord('Naïve'), 'naive');
  assert.equal(normalizeWord('—'), '');
});

test('splitCore keeps punctuation around the word', () => {
  assert.deepEqual(splitCore('“workmanship,'), { pre: '“', core: 'workmanship', post: ',' });
  assert.deepEqual(splitCore('Lord’s'), { pre: '', core: 'Lord’s', post: '' });
});

test('cleanPastedText removes footnotes, cross references and verse numbers', () => {
  const raw = '10 For we are his workmanship,[a] created in Christ Jesus (A) for good works,   which God prepared beforehand,(B) that we should walk in them.';
  assert.equal(cleanPastedText(raw), EPH);
});

test('cleanPastedText handles chapter:verse prefix, newlines and superscripts', () => {
  assert.equal(cleanPastedText('2:10 For we are\n his workmanship'), 'For we are his workmanship');
  assert.equal(cleanPastedText('¹⁰For we are'), 'For we are');
});

test('cleanPastedText removes inline verse numbers of a range', () => {
  const ref = parseReference('Eph 2:8-9').ref;
  const raw = '8 For by grace you have been saved through faith. And this is not your own doing; it is the gift of God, 9 not a result of works, so that no one may boast.';
  assert.equal(
    cleanPastedText(raw, ref),
    'For by grace you have been saved through faith. And this is not your own doing; it is the gift of God, not a result of works, so that no one may boast.',
  );
  // without a ref, numbers following the leading verse number are removed too
  assert.ok(!/\b9\b/.test(cleanPastedText(raw)));
});

test('cleanPastedText strips a trailing (ESV)', () => {
  assert.equal(cleanPastedText('Jesus wept. (ESV)'), 'Jesus wept.');
});

test('pickKeyWords for Eph 2:10', () => {
  const words = splitWords(EPH);
  const keys = pickKeyWords(EPH).map((i) => words[i].replace(/[,.]/g, ''));
  for (const w of ['workmanship', 'created', 'Christ', 'Jesus', 'works', 'God', 'prepared', 'beforehand']) {
    assert.ok(keys.includes(w), `missing ${w}`);
  }
  for (const w of ['For', 'we', 'are', 'his', 'in', 'which', 'that', 'should', 'them']) {
    assert.ok(!keys.includes(w), `should skip ${w}`);
  }
});

test('pickKeyWords prefers capitalized names even if short', () => {
  const t = 'In the beginning, God created the heavens and the earth.';
  const words = splitWords(t);
  const keys = pickKeyWords(t).map((i) => words[i]);
  assert.ok(keys.includes('God'));
  assert.ok(!keys.includes('In'));
});

test('pickKeyWords always returns at least 2 for short verses', () => {
  const keys = pickKeyWords('Jesus wept.');
  assert.equal(keys.length, 2);
});

test('opening', () => {
  assert.equal(opening(EPH, 4), 'For we are his…');
  assert.equal(opening('Jesus wept.', 4), 'Jesus wept.');
});
