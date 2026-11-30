// Bible reference parsing for typed ("1 Cor 13:4-7") and spoken
// ("first Corinthians thirteen four through seven") forms.

import { findBook, bookByName, refBookName } from './books.js';
import { parseNumberWords } from './numbers.js';

export const MAX_VERSE = 176;

export const TRANSLATIONS = new Set([
  'esv', 'niv', 'kjv', 'nkjv', 'nasb', 'csb', 'hcsb', 'nlt', 'nrsv', 'rsv', 'net', 'msg', 'amp',
  'web', 'asv', 'lsb', 'ylt', 'nabre', 'ceb', 'gnt', 'nasb95', 'nasb20', 'niv84', 'bsb', 'leb',
]);

const CHAPTER_WORDS = new Set(['chapter', 'chap', 'ch']);
const VERSE_WORDS = new Set([':', 'verse', 'verses', 'v', 'vs', 'vv']);
const RANGE_WORDS = new Set(['-', 'through', 'thru', 'to']);

/** Split a reference-ish string into lowercase tokens, keeping ':' and '-' as their own tokens. */
export function tokenizeReference(str) {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐-―−]/g, '-')
    .replace(/(\d)\s*\.\s*(\d)/g, '$1:$2') // "Eph 2.10"
    .replace(/[:\-]/g, ' $& ')
    .replace(/[^a-z0-9:\- ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function readNumber(tokens, i) {
  const r = parseNumberWords(tokens, i);
  return r ? { value: r.value, end: i + r.length } : null;
}

function bookAt(tokens, i) {
  // Book names are 1–4 tokens long ("song of solomon", "first john", "1cor").
  for (let len = Math.min(4, tokens.length - i); len >= 1; len--) {
    const slice = tokens.slice(i, i + len);
    // the last token of a book name must contain letters
    if (!/[a-z]/.test(slice[slice.length - 1])) continue;
    if (slice.some((t) => t === ':' || t === '-')) continue;
    const book = findBook(slice.join(' '));
    if (book) return { book, end: i + len };
  }
  return null;
}

/**
 * Parse a reference starting at tokens[start].
 * Returns { ref, end, translation } or null.
 * options.strict: require chapter AND verse for multi-chapter books (default true).
 */
export function parseReferenceTokens(tokens, start = 0, options = {}) {
  const b = bookAt(tokens, start);
  if (!b) return null;
  const { book } = b;
  let j = b.end;
  if (CHAPTER_WORDS.has(tokens[j])) j++;
  const n1 = readNumber(tokens, j);
  if (!n1) return null;
  j = n1.end;

  let chapter;
  let verseStart;
  let verseEnd;

  const single = book.chapters === 1;
  const sepIsVerse = VERSE_WORDS.has(tokens[j]);
  let n2 = null;
  if (sepIsVerse) {
    n2 = readNumber(tokens, j + 1);
    if (n2) j = n2.end;
  } else if (!single) {
    // spoken form with no separator: "ephesians two ten"
    n2 = readNumber(tokens, j);
    if (n2) j = n2.end;
  }

  if (n2) {
    chapter = n1.value;
    verseStart = n2.value;
  } else if (single) {
    chapter = 1;
    verseStart = n1.value;
  } else {
    return null; // chapter without a verse
  }
  verseEnd = verseStart;

  if (RANGE_WORDS.has(tokens[j])) {
    let k = j + 1;
    if (VERSE_WORDS.has(tokens[k]) && tokens[k] !== ':') k++;
    const n3 = readNumber(tokens, k);
    if (n3 && n3.value > verseStart && tokens[n3.end] !== ':') {
      verseEnd = n3.value;
      j = n3.end;
    }
  }

  let translation = null;
  if (tokens[j] && TRANSLATIONS.has(tokens[j])) {
    translation = tokens[j].toUpperCase();
    j++;
  }

  if (chapter < 1 || chapter > book.chapters) return null;
  if (verseStart < 1 || verseStart > MAX_VERSE || verseEnd > MAX_VERSE) return null;
  return { ref: { book: book.name, chapter, verseStart, verseEnd }, end: j, translation };
}

/**
 * Parse a full reference string. Accepts typed and spoken forms.
 * Returns { ok: true, ref, display, translation } or { ok: false, error }.
 */
export function parseReference(input) {
  const text = String(input || '').trim();
  if (!text) return { ok: false, error: 'Enter a reference, like Ephesians 2:10.' };
  const tokens = tokenizeReference(text);
  const b = bookAt(tokens, 0);
  if (!b) return { ok: false, error: `I don't recognize the book in “${text}”.` };
  const r = parseReferenceTokens(tokens, 0);
  if (!r) {
    const book = b.book;
    const nums = tokens.slice(b.end).filter((t) => /^\d+$/.test(t)).map(Number);
    if (nums[0] > book.chapters) {
      return { ok: false, error: `${refBookName(book.name)} has ${book.chapters} chapter${book.chapters === 1 ? '' : 's'}.` };
    }
    return { ok: false, error: `Add chapter and verse, like ${refBookName(book.name)} ${book.chapters === 1 ? '5' : '1:5'}.` };
  }
  if (r.end !== tokens.length) {
    const rest = tokens.slice(r.end).join(' ');
    if (/^\d|^:|^-/.test(rest)) return { ok: false, error: 'Ranges across chapters aren’t supported — add each part separately.' };
    return { ok: false, error: `Unexpected “${rest}” after the reference.` };
  }
  return { ok: true, ref: r.ref, display: formatReference(r.ref), translation: r.translation };
}

export function formatReference(ref) {
  if (!ref) return '';
  const book = bookByName(ref.book);
  const name = refBookName(ref.book);
  const range = ref.verseEnd && ref.verseEnd > ref.verseStart ? `${ref.verseStart}–${ref.verseEnd}` : `${ref.verseStart}`;
  if (book && book.chapters === 1) return `${name} ${range}`;
  return `${name} ${ref.chapter}:${range}`;
}

export function refKey(ref) {
  if (!ref) return '';
  return `${ref.book}|${ref.chapter}|${ref.verseStart}|${ref.verseEnd || ref.verseStart}`;
}

export function sameRef(a, b) {
  return !!a && !!b && refKey(a) === refKey(b);
}

/** Sort comparator in canonical book order. */
export function compareRefs(a, b) {
  const ba = bookByName(a.book);
  const bb = bookByName(b.book);
  return (ba?.index ?? 99) - (bb?.index ?? 99) || a.chapter - b.chapter || a.verseStart - b.verseStart;
}
