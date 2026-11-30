import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberToWords, parseNumberWords } from '../js/core/numbers.js';

const parse = (s) => {
  const r = parseNumberWords(s.split(' '));
  return r && [r.value, r.length];
};

test('numberToWords', () => {
  assert.equal(numberToWords(0), 'zero');
  assert.equal(numberToWords(13), 'thirteen');
  assert.equal(numberToWords(40), 'forty');
  assert.equal(numberToWords(77), 'seventy seven');
  assert.equal(numberToWords(119), 'one hundred nineteen');
  assert.equal(numberToWords(176), 'one hundred seventy six');
  assert.equal(numberToWords(3000), 'three thousand');
});

test('parseNumberWords basic forms', () => {
  assert.deepEqual(parse('ten'), [10, 1]);
  assert.deepEqual(parse('twenty eight'), [28, 2]);
  assert.deepEqual(parse('one hundred nineteen'), [119, 3]);
  assert.deepEqual(parse('one hundred and nineteen'), [119, 4]);
  assert.deepEqual(parse('a hundred'), [100, 2]);
  assert.deepEqual(parse('one hundred seventy six'), [176, 4]);
  assert.deepEqual(parse('176'), [176, 1]);
  assert.deepEqual(parse('three thousand'), [3000, 2]);
  assert.deepEqual(parse('five thousand and twenty'), [5020, 4]);
});

test('every number 1..200 round-trips through words', () => {
  for (let n = 1; n <= 200; n++) {
    const words = numberToWords(n).split(' ');
    const r = parseNumberWords(words);
    assert.equal(r.value, n, `failed for ${n}`);
    assert.equal(r.length, words.length);
  }
});

test('adjacent numbers that do not combine stop the run', () => {
  assert.deepEqual(parse('two ten'), [2, 1]);
  assert.deepEqual(parse('one nine'), [1, 1]);
  assert.deepEqual(parse('eight twenty eight'), [8, 1]);
  assert.deepEqual(parse('hundred and fun'), [100, 1]);
});

test('non-numbers', () => {
  assert.equal(parseNumberWords(['grace']), null);
  assert.equal(parseNumberWords(['a', 'gift']), null);
  assert.equal(parseNumberWords([]), null);
});
