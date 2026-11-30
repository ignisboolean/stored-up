import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReference, formatReference, tokenizeReference, parseReferenceTokens, refKey, compareRefs } from '../js/core/reference.js';
import { BOOKS, findBook, bookKey } from '../js/core/books.js';

const disp = (s) => {
  const r = parseReference(s);
  assert.ok(r.ok, `expected "${s}" to parse: ${r.error}`);
  return r.display;
};

test('66 books with plausible chapter counts', () => {
  assert.equal(BOOKS.length, 66);
  assert.equal(BOOKS.filter((b) => b.testament === 'OT').length, 39);
  assert.equal(BOOKS.reduce((s, b) => s + b.chapters, 0), 1189);
});

test('every book parses by full name and every alias', () => {
  for (const b of BOOKS) {
    assert.equal(findBook(b.name)?.name, b.name, b.name);
    for (const a of b.aliases) assert.equal(findBook(a)?.name, b.name, `${a} -> ${b.name}`);
  }
});

test('Ephesians variants', () => {
  for (const s of ['Eph 2:10', 'Eph. 2:10', 'Ephes 2:10', 'Ephesians 2:10', 'ephesians 2:10', 'EPH 2.10', 'Eph 2 : 10']) {
    assert.equal(disp(s), 'Ephesians 2:10', s);
  }
});

test('numbered books', () => {
  for (const s of ['1 Cor 13:4', '1Cor 13:4', '1st Corinthians 13:4', 'First Corinthians 13:4', 'I Cor 13:4', '1 Co 13:4']) {
    assert.equal(disp(s), '1 Corinthians 13:4', s);
  }
  assert.equal(disp('II Tim 3:16'), '2 Timothy 3:16');
  assert.equal(disp('2nd Timothy 3:16'), '2 Timothy 3:16');
  assert.equal(disp('III John 4'), '3 John 4');
  assert.equal(disp('1 Jn 1:9'), '1 John 1:9');
  assert.equal(disp('1 Pet 5:7'), '1 Peter 5:7');
  assert.equal(disp('1 Thess 5:16-18'), '1 Thessalonians 5:16–18');
});

test('Psalms and Song of Songs', () => {
  for (const s of ['Ps 23:1', 'Psalm 23:1', 'Psalms 23:1', 'Psa 23:1']) assert.equal(disp(s), 'Psalm 23:1', s);
  assert.equal(disp('Psalm 119:176'), 'Psalm 119:176');
  assert.equal(disp('Song of Songs 2:4'), 'Song of Solomon 2:4');
  assert.equal(disp('Song of Solomon 8:6'), 'Song of Solomon 8:6');
  assert.equal(disp('Song 8:6'), 'Song of Solomon 8:6');
});

test('ranges', () => {
  const r = parseReference('Eph 2:8-10');
  assert.deepEqual(r.ref, { book: 'Ephesians', chapter: 2, verseStart: 8, verseEnd: 10 });
  assert.equal(r.display, 'Ephesians 2:8–10');
  assert.equal(disp('Eph 2:8–10'), 'Ephesians 2:8–10');
  assert.equal(disp('Eph 2:8 - 10'), 'Ephesians 2:8–10');
});

test('single-chapter books', () => {
  assert.equal(disp('Jude 24'), 'Jude 24');
  assert.equal(disp('Jude 1:24'), 'Jude 24');
  assert.equal(disp('Jude 24-25'), 'Jude 24–25');
  assert.equal(disp('Philemon 6'), 'Philemon 6');
  assert.equal(disp('Obad 15'), 'Obadiah 15');
});

test('other common abbreviations', () => {
  const cases = {
    'Gen 1:1': 'Genesis 1:1', 'Ex 20:3': 'Exodus 20:3', 'Deut 6:5': 'Deuteronomy 6:5', 'Josh 1:9': 'Joshua 1:9',
    'Prov 3:5-6': 'Proverbs 3:5–6', 'Isa 40:31': 'Isaiah 40:31', 'Jer 29:11': 'Jeremiah 29:11',
    'Lam 3:22-23': 'Lamentations 3:22–23', 'Mic 6:8': 'Micah 6:8', 'Matt 6:33': 'Matthew 6:33',
    'Mt 28:19': 'Matthew 28:19', 'Mk 10:45': 'Mark 10:45', 'Lk 9:23': 'Luke 9:23', 'Jn 3:16': 'John 3:16',
    'Rom 8:28': 'Romans 8:28', 'Gal 2:20': 'Galatians 2:20', 'Phil 4:13': 'Philippians 4:13',
    'Col 3:23': 'Colossians 3:23', 'Heb 11:1': 'Hebrews 11:1', 'Jas 1:22': 'James 1:22',
    'Rev 21:4': 'Revelation 21:4', 'Revelations 3:20': 'Revelation 3:20', 'Philem 6': 'Philemon 6',
    'Hebrew 12:1': 'Hebrews 12:1', 'Ecc 3:1': 'Ecclesiastes 3:1',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(disp(input), expected, input);
});

test('spoken forms', () => {
  assert.equal(disp('Ephesians two ten'), 'Ephesians 2:10');
  assert.equal(disp('Ephesians chapter two verse ten'), 'Ephesians 2:10');
  assert.equal(disp('first John one nine'), '1 John 1:9');
  assert.equal(disp('First Corinthians thirteen four through seven'), '1 Corinthians 13:4–7');
  assert.equal(disp('Romans eight twenty eight'), 'Romans 8:28');
  assert.equal(disp('John three sixteen'), 'John 3:16');
  assert.equal(disp('Psalm one hundred nineteen verse one hundred seventy six'), 'Psalm 119:176');
  assert.equal(disp('psalm one hundred and nineteen one hundred seventy six'), 'Psalm 119:176');
  assert.equal(disp('second Timothy three sixteen'), '2 Timothy 3:16');
  assert.equal(disp('Jude twenty four'), 'Jude 24');
  assert.equal(disp('Song of Songs two four'), 'Song of Solomon 2:4');
  assert.equal(disp('Ephesians two eight to ten'), 'Ephesians 2:8–10');
});

test('translation suffix is detected', () => {
  const r = parseReference('Eph 2:10 ESV');
  assert.ok(r.ok);
  assert.equal(r.translation, 'ESV');
});

test('validation errors', () => {
  assert.equal(parseReference('').ok, false);
  assert.match(parseReference('Hezekiah 3:1').error, /recognize/);
  assert.match(parseReference('Eph 7:1').error, /6 chapters/);
  assert.match(parseReference('Jude 2:3').error, /1 chapter/);
  assert.match(parseReference('Eph 2').error, /chapter and verse/);
  assert.equal(parseReference('Psalm 119:177').ok, false);
  assert.match(parseReference('John 3:16-4:2').error, /across chapters/);
  assert.equal(parseReference('Jud 1:5').ok, false); // ambiguous: Judges or Jude
  assert.equal(parseReference('Phi 1:5').ok, false); // ambiguous
});

test('bookKey normalizes ordinals', () => {
  assert.equal(bookKey('First John'), '1john');
  assert.equal(bookKey('1st  Cor.'), '1cor');
  assert.equal(bookKey('II Kings'), '2kings');
  assert.equal(bookKey('Isaiah'), 'isaiah');
});

test('parseReferenceTokens stops at the end of the reference', () => {
  const tokens = tokenizeReference('Ephesians 2:10 for we are');
  const r = parseReferenceTokens(tokens, 0);
  assert.equal(r.end, 4);
  assert.equal(refKey(r.ref), 'Ephesians|2|10|10');
  // "to" is only a range word when a number follows
  const t2 = tokenizeReference('romans one seven to all those in rome');
  const r2 = parseReferenceTokens(t2, 0);
  assert.deepEqual(r2.ref, { book: 'Romans', chapter: 1, verseStart: 7, verseEnd: 7 });
});

test('formatReference and ordering', () => {
  assert.equal(formatReference({ book: 'Psalms', chapter: 23, verseStart: 1, verseEnd: 1 }), 'Psalm 23:1');
  const refs = ['Rom 8:28', 'Gen 1:1', 'Rom 3:23', 'John 3:16'].map((s) => parseReference(s).ref);
  refs.sort(compareRefs);
  assert.deepEqual(refs.map(formatReference), ['Genesis 1:1', 'John 3:16', 'Romans 3:23', 'Romans 8:28']);
});
