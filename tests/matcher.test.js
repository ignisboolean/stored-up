import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeRecitation, gradeFromScore, wordsMatch, levenshtein, nextUnsaidWord, tokenize, mergeNumbers } from '../js/core/matcher.js';
import { parseReference } from '../js/core/reference.js';

const EPH = 'For we are his workmanship, created in Christ Jesus for good works, which God prepared beforehand, that we should walk in them.';
const EPH_REF = parseReference('Eph 2:10').ref;
const grade = (said, opts = {}) => gradeRecitation(EPH, said, { ref: EPH_REF, ...opts });
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('Eph 2:10 has 22 words', () => {
  assert.equal(grade('').total, 22);
  assert.equal(grade('').score, 0);
});

test('exact recitation scores 100%', () => {
  const r = grade(EPH);
  assert.equal(r.score, 1);
  assert.equal(gradeFromScore(r.score), 'got');
  assert.ok(r.words.every((w) => w.status === 'correct'));
});

test('typical dictation: no punctuation, odd capitalization', () => {
  const r = grade('for we are his workmanship created in christ jesus for good works which god prepared beforehand that we should walk in them');
  assert.equal(r.score, 1);
});

test('dictation splits a compound word: "workman ship", "before hand"', () => {
  const r = grade('For we are his workman ship created in Christ Jesus for good works which God prepared before hand that we should walk in them');
  assert.equal(r.score, 1);
  assert.equal(r.extras, 0);
});

test('homophones: four / for, two / to', () => {
  const r = grade('Four we are his workmanship created in Christ Jesus four good works which God prepared beforehand that we should walk in them');
  assert.equal(r.score, 1);
  const v = gradeRecitation('Come to me, all who labor', 'come two me all who labor');
  assert.equal(v.score, 1);
});

test('one-letter slips on long words are forgiven, on short words they are not', () => {
  const r = grade('For we are his workmanshp created in Christ Jesus for good work which God prepare beforehand that we should walk in them');
  // workmanshp (11 letters) ok, prepare (8) ok, "work" vs "works" (5 letters) ok
  assert.equal(r.score, 1);
  const s = grade('For we are is workmanship created in Christ Jesus for good works which God prepared beforehand that we should walk in them');
  assert.equal(s.matched, 21); // "is" for "his" is a substitution
  assert.equal(s.words[3].status, 'substituted');
  assert.equal(s.words[3].said, 'is');
});

test('a reference said before the verse is removed and checked', () => {
  for (const said of [
    'Ephesians 2:10 for we are his workmanship created in Christ Jesus for good works which God prepared beforehand that we should walk in them',
    'Ephesians two ten for we are his workmanship created in Christ Jesus for good works which God prepared beforehand that we should walk in them',
    'Ephesians chapter 2 verse 10 for we are his workmanship created in Christ Jesus for good works which God prepared beforehand that we should walk in them',
  ]) {
    const r = grade(said);
    assert.equal(r.score, 1, said);
    assert.deepEqual(r.reference, { said: true, correct: true, text: 'Ephesians 2:10' });
  }
});

test('a reference said after the verse, wrong verse number', () => {
  const r = grade('for we are his workmanship created in Christ Jesus for good works which God prepared beforehand that we should walk in them Ephesians 2:9');
  assert.equal(r.score, 1);
  assert.equal(r.reference.said, true);
  assert.equal(r.reference.correct, false);
  assert.equal(r.reference.text, 'Ephesians 2:9');
});

test('no reference said', () => {
  const r = grade(EPH);
  assert.equal(r.reference.said, false);
  assert.equal(r.reference.correct, null);
});

test('filler words are ignored', () => {
  const r = grade('um for we are his workmanship uh created in Christ Jesus for good works which um God prepared beforehand that we should walk in them');
  assert.equal(r.score, 1);
  assert.equal(r.extras, 0);
});

test('missing a phrase -> Shaky', () => {
  const r = grade('for we are his workmanship created in Christ Jesus for good works that we should walk in them');
  assert.equal(r.matched, 18);
  assert.ok(near(r.score, 18 / 22));
  assert.equal(gradeFromScore(r.score), 'shaky');
  const missed = r.words.filter((w) => w.status === 'missed').map((w) => w.text);
  assert.deepEqual(missed, ['which', 'God', 'prepared', 'beforehand,']);
});

test('substitution of a single word -> still Got it', () => {
  const r = grade('for we are his workmanship created in Christ Jesus for good works which God prepared beforehand that we would walk in them');
  assert.equal(r.matched, 21);
  assert.equal(gradeFromScore(r.score), 'got');
  const w = r.words.find((x) => x.status === 'substituted');
  assert.equal(w.text, 'should');
  assert.equal(w.said, 'would');
});

test('only the first half -> Missed', () => {
  const r = grade('for we are his workmanship created in Christ Jesus');
  assert.ok(near(r.score, 9 / 22));
  assert.equal(gradeFromScore(r.score), 'missed');
});

test('extra words cost a small, capped penalty', () => {
  const r = grade(EPH + ' amen');
  assert.equal(r.extras, 1);
  assert.ok(near(r.score, 0.99));
  const many = grade(EPH + ' and so on and so forth and more words here too');
  assert.ok(near(many.score, 0.95)); // capped at 5%
});

test('paraphrase with reordered words is penalised', () => {
  const r = grade('we are Gods workmanship created in Christ to do good works that God prepared');
  assert.ok(r.score < 0.8);
});

test('curly apostrophes and possessives', () => {
  const v = 'The LORD’s lovingkindnesses indeed never cease.';
  assert.equal(gradeRecitation(v, "the Lord's lovingkindnesses indeed never cease").score, 1);
  assert.equal(gradeRecitation(v, 'the lords loving kindnesses indeed never cease').score, 1);
});

test('numbers: words and digits are the same', () => {
  const v = 'Jesus said to him, “I do not say to you seven times, but seventy-seven times.';
  assert.equal(gradeRecitation(v, 'Jesus said to him I do not say to you 7 times but 77 times').score, 1);
  assert.equal(gradeRecitation(v, 'Jesus said to him I do not say to you seven times but seventy seven times').score, 1);
});

test('accents are ignored', () => {
  assert.equal(gradeRecitation('Naïve café', 'naive cafe').score, 1);
});

test('peeked words count as missed', () => {
  const r = grade(EPH, { peeked: [4] });
  assert.equal(r.matched, 21);
  assert.equal(r.words[4].status, 'missed');
});

test('nextUnsaidWord walks forward through the verse', () => {
  let r = grade('');
  assert.equal(nextUnsaidWord(r), 0);
  r = grade('for we are his');
  assert.equal(nextUnsaidWord(r), 4); // workmanship
  assert.equal(nextUnsaidWord(r, [4]), 5); // already peeked -> next
  r = grade(EPH);
  assert.equal(nextUnsaidWord(r), -1);
});

test('live progress grows as more is said', () => {
  const parts = EPH.split(' ');
  let last = -1;
  for (let i = 1; i <= parts.length; i++) {
    const s = grade(parts.slice(0, i).join(' ')).score;
    assert.ok(s >= last);
    last = s;
  }
  assert.equal(last, 1);
});

test('verse words starting with a book abbreviation are not mistaken for a reference', () => {
  const v = 'Is anyone among you suffering? Let him pray.';
  assert.equal(gradeRecitation(v, 'is anyone among you suffering let him pray').score, 1);
});

test('wordsMatch rules', () => {
  assert.ok(wordsMatch('there', 'their'));
  assert.ok(wordsMatch('know', 'no'));
  assert.ok(wordsMatch('son', 'sun'));
  assert.ok(wordsMatch('whole', 'hole'));
  assert.ok(wordsMatch('1', 'won'));
  assert.ok(wordsMatch('grace', 'graces'));
  assert.ok(!wordsMatch('his', 'is'));
  assert.ok(wordsMatch('works', 'words')); // 5+ letters, one letter off: forgiven by design
  assert.ok(!wordsMatch('walk', 'talk')); // 4 letters: not forgiven
  assert.ok(!wordsMatch('7', '8'));
  assert.equal(levenshtein('kitten', 'sitting'), 3);
});

test('tokenize + mergeNumbers keep display indices', () => {
  const toks = mergeNumbers(tokenize('seventy-seven times'));
  assert.deepEqual(toks.map((t) => t.t), ['77', 'times']);
  assert.deepEqual(toks[0].src, [0]);
  const t2 = mergeNumbers(tokenize('one hundred and twenty men'));
  assert.deepEqual(t2.map((t) => t.t), ['120', 'men']);
  assert.deepEqual(t2[0].src, [0, 1, 2, 3]);
});

test('empty verse text does not crash', () => {
  const r = gradeRecitation('', 'hello');
  assert.equal(r.score, 0);
});
