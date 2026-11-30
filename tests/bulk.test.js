import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBulk, spreadOffsets } from '../js/core/bulk.js';
import { seededRandom } from '../js/core/random.js';

test('parses lines with each separator', () => {
  const input = [
    'Eph 2:10 ESV — For we are His workmanship',
    'Rom 8:28 NIV - And we know that in all things',
    'John 3:16 | For God so loved the world',
    'Ps 23:1: The LORD is my shepherd; I shall not want.',
    '1 Cor 13:4-7 – Love is patient and kind',
    'Phil 4:13 (KJV) — I can do all things',
    'Jude 24 — Now to him who is able',
  ].join('\n');
  const { entries, errors } = parseBulk(input, 'ESV');
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 7);
  assert.equal(entries[0].reference, 'Ephesians 2:10');
  assert.equal(entries[0].translation, 'ESV');
  assert.equal(entries[0].text, 'For we are His workmanship');
  assert.equal(entries[1].translation, 'NIV');
  assert.equal(entries[2].translation, 'ESV'); // default
  assert.equal(entries[3].reference, 'Psalm 23:1');
  assert.equal(entries[3].text, 'The LORD is my shepherd; I shall not want.');
  assert.equal(entries[4].reference, '1 Corinthians 13:4–7');
  assert.equal(entries[4].text, 'Love is patient and kind');
  assert.equal(entries[5].translation, 'KJV');
  assert.equal(entries[6].reference, 'Jude 24');
});

test('cleans footnotes in bulk text', () => {
  const { entries } = parseBulk('Eph 2:10 — For we are his workmanship,[a] created (A) in Christ');
  assert.equal(entries[0].text, 'For we are his workmanship, created in Christ');
});

test('reports bad lines and joins continuation lines', () => {
  const input = [
    'Ps 23:1-2 — The LORD is my shepherd;',
    'I shall not want.',
    '',
    'Hezekiah 3:1 — not a book',
    'Rom 8:28 And we know', // no separator
    'random line',
  ].join('\n');
  const { entries, errors } = parseBulk(input);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].text, 'The LORD is my shepherd; I shall not want.');
  assert.deepEqual(errors.map((e) => e.line), [4, 5, 6]);
});

test('spreadOffsets spreads known verses across 7–10 days, none today', () => {
  const rng = seededRandom(1);
  const offsets = spreadOffsets(30, rng);
  assert.equal(offsets.length, 30);
  assert.ok(offsets.every((d) => d >= 1 && d <= 10));
  const counts = {};
  for (const d of offsets) counts[d] = (counts[d] || 0) + 1;
  const days = Object.keys(counts).length;
  assert.ok(days >= 7 && days <= 10, `days used: ${days}`);
  assert.ok(Math.max(...Object.values(counts)) <= 5);
  assert.ok(spreadOffsets(3, rng).every((d) => d >= 1));
  assert.deepEqual(spreadOffsets(0), []);
});
