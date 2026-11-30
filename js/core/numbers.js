// Number words <-> numbers. Used by the reference parser (spoken references)
// and by the matcher (so "seventy-seven" and "77" compare equal).

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const UNIT_VAL = new Map(UNITS.map((w, i) => [w, i]));
const TEEN_VAL = new Map(TEENS.map((w, i) => [w, i + 10]));
const TENS_VAL = new Map(TENS.map((w, i) => [w, i * 10]).filter(([w]) => w));
TENS_VAL.set('fourty', 40); // common misspelling

export const ORDINALS = new Map([
  ['first', 1], ['1st', 1],
  ['second', 2], ['2nd', 2],
  ['third', 3], ['3rd', 3],
]);

export function isNumberWord(w) {
  return UNIT_VAL.has(w) || TEEN_VAL.has(w) || TENS_VAL.has(w) || w === 'hundred' || w === 'thousand';
}

export function numberToWords(n) {
  if (!Number.isInteger(n) || n < 0 || n > 999999) throw new RangeError(`Unsupported number: ${n}`);
  if (n < 10) return UNITS[n];
  if (n < 20) return TEENS[n - 10];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + UNITS[n % 10] : '');
  if (n < 1000) {
    const rest = n % 100;
    return UNITS[Math.floor(n / 100)] + ' hundred' + (rest ? ' ' + numberToWords(rest) : '');
  }
  const rest = n % 1000;
  return numberToWords(Math.floor(n / 1000)) + ' thousand' + (rest ? ' ' + numberToWords(rest) : '');
}

function under100(t, i) {
  const w = t[i];
  if (w === undefined) return null;
  if (UNIT_VAL.has(w)) return { value: UNIT_VAL.get(w), end: i + 1 };
  if (TEEN_VAL.has(w)) return { value: TEEN_VAL.get(w), end: i + 1 };
  if (TENS_VAL.has(w)) {
    const v = TENS_VAL.get(w);
    const u = t[i + 1];
    if (u !== undefined && UNIT_VAL.has(u) && UNIT_VAL.get(u) > 0) return { value: v + UNIT_VAL.get(u), end: i + 2 };
    return { value: v, end: i + 1 };
  }
  return null;
}

function under1000(t, i) {
  const w = t[i];
  let hundreds = null;
  let j = i;
  if (w === 'hundred') {
    hundreds = 100;
    j = i + 1;
  } else if ((w === 'a' || (UNIT_VAL.has(w) && UNIT_VAL.get(w) > 0)) && t[i + 1] === 'hundred') {
    hundreds = (w === 'a' ? 1 : UNIT_VAL.get(w)) * 100;
    j = i + 2;
  }
  if (hundreds === null) return under100(t, i);
  if (t[j] === 'and') {
    const r = under100(t, j + 1);
    if (r) return { value: hundreds + r.value, end: r.end };
    return { value: hundreds, end: j };
  }
  const r = under100(t, j);
  if (r) return { value: hundreds + r.value, end: r.end };
  return { value: hundreds, end: j };
}

/**
 * Parse a run of number words (or a single digit token) starting at tokens[start].
 * Returns { value, length } or null. Tokens must already be lowercase.
 * "one hundred and nineteen" -> 119, "seventy six" -> 76, "176" -> 176.
 * Adjacent numbers that don't combine grammatically ("two ten") stop the run.
 */
export function parseNumberWords(tokens, start = 0) {
  const w = tokens[start];
  if (w === undefined) return null;
  if (/^\d+$/.test(w)) return { value: parseInt(w, 10), length: 1 };
  let first;
  if ((w === 'a' || w === 'one') && tokens[start + 1] === 'thousand') {
    first = { value: 1, end: start + 1 };
  } else {
    first = under1000(tokens, start);
  }
  if (!first) return null;
  if (tokens[first.end] === 'thousand') {
    const base = first.value * 1000;
    let j = first.end + 1;
    if (tokens[j] === 'and') {
      const r = under1000(tokens, j + 1);
      if (r) return { value: base + r.value, length: r.end - start };
      return { value: base, length: j - start };
    }
    const r = under1000(tokens, j);
    if (r && r.value < 1000) return { value: base + r.value, length: r.end - start };
    return { value: base, length: j - start };
  }
  return { value: first.value, length: first.end - start };
}
