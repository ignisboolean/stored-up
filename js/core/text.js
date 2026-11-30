// Verse text helpers: cleaning pasted text, splitting into words,
// normalizing words for comparison and choosing key words.

export const STOPWORDS = new Set(`
a about above after again against all am an and any are as at be because been before being
below between both but by can could did do does doing down during each few for from further
had has have having he her here hers herself him himself his how i if in into is it its itself
just me more most my myself no nor not now of off on once only or other our ours ourselves out
over own same she should so some such than that the their theirs them themselves then there
these they this those through to too under until up very was we were what when where which
while who whom why will with would you your yours yourself yourselves
thee thou thy thine ye unto hath hast doth dost art shall shalt upon also even let may might
must yea nay lo o oh us one every whoever whatever whom whose into neither either yet
said says say came come went go made make like
`.trim().split(/\s+/));

const APOSTROPHES = /['‘’ʼ`´]/g;

/** Lowercase, strip accents, drop apostrophes and all other punctuation. "Lord’s," -> "lords" */
export function normalizeWord(w) {
  return String(w)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/[^a-z0-9]+/g, '');
}

/** Split verse text into display words on whitespace. */
export function splitWords(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean);
}

/** Split a display word into leading punctuation, core, trailing punctuation. */
export function splitCore(word) {
  const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(word);
  if (!m || !m[2]) return { pre: '', core: word, post: '' };
  return { pre: m[1], core: m[2], post: m[3] };
}

export function coreOf(word) {
  return splitCore(word).core;
}

/**
 * Clean text pasted from a Bible website or app:
 * footnote markers ([a], (A)), verse numbers, superscripts, stray whitespace.
 * `ref` (optional) lets us strip inline verse numbers of a range (Eph 2:8–10).
 */
export function cleanPastedText(raw, ref = null) {
  let t = String(raw || '');
  t = t.replace(/\r\n?/g, '\n');
  t = t.replace(/[¹²³⁰-⁹]+/g, ' '); // superscript digits
  t = t.replace(/\[[A-Za-z0-9]{1,3}\]/g, ''); // [a] [12] footnotes
  t = t.replace(/\((?:[A-Z]{1,3})\)/g, ''); // (A) (AB) cross references
  t = t.replace(/\((?:ESV|NIV|KJV|NKJV|NASB|CSB|NLT|NRSV|RSV|NET|BSB|LSB)\)\s*$/i, '');
  t = t.replace(/\s+/g, ' ').trim();
  // Leading chapter/verse number ("10 For we are…", "2:10 For…", "2 For by grace").
  let lead = null;
  const m = /^(\d{1,3})(?::(\d{1,3}))?\s+(?=\S)/.exec(t);
  if (m) {
    lead = m[2] ? +m[2] : +m[1];
    t = t.slice(m[0].length);
  }
  // Inline verse numbers for a range: strip the expected numbers in sequence.
  let expected = [];
  if (ref && ref.verseEnd > ref.verseStart) {
    for (let v = ref.verseStart + 1; v <= ref.verseEnd; v++) expected.push(v);
  } else if (lead !== null) {
    for (let v = lead + 1; v <= lead + 40; v++) expected.push(v);
  }
  if (expected.length) {
    const words = t.split(' ');
    const out = [];
    let k = 0;
    for (const w of words) {
      if (k < expected.length && w === String(expected[k])) {
        k++;
        continue;
      }
      out.push(w);
    }
    t = out.join(' ');
  }
  t = t.replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return t;
}

/**
 * Choose key words automatically: skip stopwords, prefer 4+ letter words and
 * capitalized names. Returns display-word indices in reading order.
 */
export function pickKeyWords(text) {
  const words = splitWords(text);
  const scored = [];
  words.forEach((w, i) => {
    const core = coreOf(w);
    const norm = normalizeWord(core);
    if (!norm || /^\d+$/.test(norm)) return;
    if (STOPWORDS.has(norm)) return;
    const sentenceStart = i === 0 || /[.!?:;"“]$/.test(words[i - 1]);
    const capitalized = /^\p{Lu}/u.test(core) && !sentenceStart;
    if (norm.length < 4 && !capitalized) return;
    scored.push({ i, score: norm.length + (capitalized ? 4 : 0) });
  });
  const max = Math.max(2, Math.round(words.length * 0.45));
  if (scored.length > max) {
    scored.sort((a, b) => b.score - a.score || a.i - b.i);
    scored.length = max;
  }
  // Very short verses: fall back to any non-stopword so exercises still work.
  if (scored.length < 2) {
    words.forEach((w, i) => {
      const norm = normalizeWord(w);
      if (norm && !scored.some((s) => s.i === i) && !STOPWORDS.has(norm) && scored.length < 2) scored.push({ i });
    });
  }
  return scored.map((s) => s.i).sort((a, b) => a - b);
}

/** First n words of a verse for list rows and address options. */
export function opening(text, n = 6) {
  const words = splitWords(text);
  return words.slice(0, n).join(' ') + (words.length > n ? '…' : '');
}
