// Grades a recitation (speech-to-text or dictated text) against a verse.
// Word-level edit-distance alignment with forgiving word comparison.

import { splitWords, normalizeWord } from './text.js';
import { parseNumberWords, ORDINALS } from './numbers.js';
import { parseReferenceTokens, sameRef, formatReference } from './reference.js';

export const DEFAULT_THRESHOLDS = { got: 0.95, shaky: 0.8 };
export const EXTRA_PENALTY = 0.01; // per extra spoken word
export const EXTRA_PENALTY_CAP = 0.05;

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'ah', 'hmm', 'hm', 'mm', 'mhm']);

// Homophone groups after normalization (numbers are already digits).
const HOMOPHONE_GROUPS = [
  ['to', 'too', '2'], ['for', 'fore', '4'], ['one', 'won', '1'], ['ate', '8'],
  ['there', 'their', 'theyre'], ['know', 'no'], ['knew', 'new'], ['knows', 'nose'],
  ['son', 'sun'], ['sons', 'suns'], ['whole', 'hole'], ['wholly', 'holy'], ['right', 'write', 'rite'],
  ['here', 'hear'], ['see', 'sea'], ['seas', 'sees', 'seize'], ['be', 'bee'], ['by', 'buy', 'bye'],
  ['wait', 'weight'], ['way', 'weigh'], ['made', 'maid'], ['peace', 'piece'], ['pray', 'prey'],
  ['prays', 'praise', 'preys'], ['prophet', 'profit'], ['prophets', 'profits'], ['raise', 'rays', 'raze'],
  ['reign', 'rain', 'rein'], ['soul', 'sole'], ['souls', 'soles'], ['some', 'sum'], ['seen', 'scene'],
  ['through', 'threw', 'thru'], ['would', 'wood'], ['which', 'witch'], ['your', 'youre'],
  ['lead', 'led'], ['mourning', 'morning'], ['our', 'hour'], ['ours', 'hours'], ['flee', 'flea'],
  ['heard', 'herd'], ['wear', 'where', 'ware'], ['aloud', 'allowed'], ['altar', 'alter'],
  ['counsel', 'council'], ['meet', 'meat', 'mete'], ['passed', 'past'], ['plain', 'plane'],
  ['road', 'rode', 'rowed'], ['sent', 'cent', 'scent'], ['so', 'sow', 'sew'], ['steal', 'steel'],
  ['vain', 'vein', 'vane'], ['whose', 'whos'], ['yoke', 'yolk'], ['idol', 'idle'], ['idols', 'idles'],
  ['night', 'knight'], ['not', 'knot'], ['bear', 'bare'], ['born', 'borne'], ['great', 'grate'],
  ['die', 'dye'], ['mustard', 'mustered'], ['tale', 'tail'], ['wine', 'whine'], ['week', 'weak'],
  ['days', 'daze'], ['due', 'dew'], ['feet', 'feat'], ['main', 'mane'], ['pain', 'pane'],
  ['rose', 'rows'], ['symbol', 'cymbal'], ['cymbals', 'symbols'], ['ascent', 'assent'],
  ['lo', 'low'], ['therefore', 'therefor'], ['shown', 'shone'], ['throne', 'thrown'],
  ['seed', 'cede'], ['need', 'knead'], ['blew', 'blue'], ['wrest', 'rest'],
  ['vial', 'vile'], ['berry', 'bury'], ['in', 'inn'],
  ['eye', 'i', 'aye'], ['grown', 'groan'], ['oh', 'o', 'owe'], ['thee', 'the'],
];

const HOMOPHONES = new Map();
for (const group of HOMOPHONE_GROUPS) {
  for (const w of group) {
    if (!HOMOPHONES.has(w)) HOMOPHONES.set(w, new Set());
    for (const o of group) if (o !== w) HOMOPHONES.get(w).add(o);
  }
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Does spoken word s count as verse word v? Both already normalized. */
export function wordsMatch(v, s) {
  if (v === s) return true;
  if (!v || !s) return false;
  if (HOMOPHONES.get(v)?.has(s)) return true;
  if (/^\d+$/.test(v) || /^\d+$/.test(s)) return false;
  if (v.length >= 5 && Math.abs(v.length - s.length) <= 1 && levenshtein(v, s) <= 1) return true;
  return false;
}

/**
 * Tokenize text into normalized tokens, keeping the index of the display word
 * each token came from. ':' and '-' between digits are kept as tokens so a
 * spoken reference ("2:8-10") can be detected; they're dropped afterwards.
 */
export function tokenize(text, { keepRefPunct = false } = {}) {
  let t = String(text || '');
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1'); // 1,000 -> 1000
  t = t.replace(/&/g, ' and ');
  if (keepRefPunct) t = t.replace(/(\d)\s*([:.\-–—])\s*(?=\d)/g, (m, d, p) => `${d} ${p === '.' || p === ':' ? ':' : '-'} `);
  const words = splitWords(t);
  const tokens = [];
  words.forEach((w, src) => {
    if (keepRefPunct && (w === ':' || w === '-')) {
      tokens.push({ t: w, src: [src], raw: w });
      return;
    }
    const lowered = w
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/['‘’ʼ`´]/g, '');
    for (const part of lowered.split(/[^a-z0-9]+/)) {
      if (part) tokens.push({ t: part, src: [src], raw: w });
    }
  });
  return tokens;
}

/** Merge runs of number words / digits into a single digit token; "1st" -> "first". */
export function mergeNumbers(tokens) {
  const out = [];
  const texts = tokens.map((x) => x.t);
  for (let i = 0; i < tokens.length; ) {
    const tok = tokens[i];
    const ord = ORDINALS.get(tok.t);
    if (ord && /\d/.test(tok.t)) {
      out.push({ ...tok, t: ['', 'first', 'second', 'third'][ord] });
      i++;
      continue;
    }
    if (tok.t === 'a' && texts[i + 1] !== 'hundred' && texts[i + 1] !== 'thousand') {
      out.push(tok);
      i++;
      continue;
    }
    const n = parseNumberWords(texts, i);
    if (n) {
      const group = tokens.slice(i, i + n.length);
      const src = [...new Set(group.flatMap((g) => g.src))];
      out.push({ t: String(n.value), src, raw: group.map((g) => g.raw).join(' ') });
      i += n.length;
    } else {
      out.push(tok);
      i++;
    }
  }
  return out;
}

/** Find and remove a spoken reference at the start or end of the transcript. */
export function extractReference(tokens) {
  const texts = tokens.map((x) => x.t);
  const found = [];
  const start = parseReferenceTokens(texts, 0);
  let lo = 0;
  let hi = tokens.length;
  if (start) {
    found.push(start.ref);
    lo = start.end;
  }
  for (let i = Math.max(lo, tokens.length - 14); i < tokens.length; i++) {
    const r = parseReferenceTokens(texts, i);
    if (r && r.end === tokens.length) {
      found.push(r.ref);
      hi = i;
      break;
    }
  }
  return { refs: found, tokens: tokens.slice(lo, hi) };
}

function align(V, S) {
  const n = V.length;
  const m = S.length;
  const INF = 1e9;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
  const bt = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  dp[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (i === 0 && j === 0) continue;
      let best = INF;
      let op = null;
      const consider = (cost, o) => {
        if (cost < best) {
          best = cost;
          op = o;
        }
      };
      if (i > 0 && j > 0) {
        const ok = wordsMatch(V[i - 1].t, S[j - 1].t);
        consider(dp[i - 1][j - 1] + (ok ? 0 : 1), ok ? 'match' : 'sub');
      }
      if (i > 0 && j > 1 && wordsMatch(V[i - 1].t, S[j - 2].t + S[j - 1].t)) consider(dp[i - 1][j - 2], 'joinS');
      if (i > 1 && j > 0 && wordsMatch(V[i - 2].t + V[i - 1].t, S[j - 1].t)) consider(dp[i - 2][j - 1], 'joinV');
      if (i > 0) consider(dp[i - 1][j] + 1, 'del');
      if (j > 0) consider(dp[i][j - 1] + 1, 'ins');
      dp[i][j] = best;
      bt[i][j] = op;
    }
  }
  const ops = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const op = bt[i][j];
    if (op === 'match' || op === 'sub') {
      ops.push({ op, v: [i - 1], s: [j - 1] });
      i--;
      j--;
    } else if (op === 'joinS') {
      ops.push({ op: 'match', v: [i - 1], s: [j - 2, j - 1] });
      i--;
      j -= 2;
    } else if (op === 'joinV') {
      ops.push({ op: 'match', v: [i - 2, i - 1], s: [j - 1] });
      i -= 2;
      j--;
    } else if (op === 'del') {
      ops.push({ op: 'del', v: [i - 1], s: [] });
      i--;
    } else {
      ops.push({ op: 'ins', v: [], s: [j - 1] });
      j--;
    }
  }
  return ops.reverse();
}

/**
 * Grade a recitation.
 * @param {string} verseText
 * @param {string} transcript
 * @param {object} opts { ref, peeked: Iterable<displayIndex>, extraPenalty, extraCap }
 * @returns {{score, matched, total, extras, words, extraWords, reference, lastSaidToken, tokens}}
 */
export function gradeRecitation(verseText, transcript, opts = {}) {
  const { ref = null, peeked = [], extraPenalty = EXTRA_PENALTY, extraCap = EXTRA_PENALTY_CAP } = opts;
  const displayWords = splitWords(verseText);
  const V = mergeNumbers(tokenize(verseText));
  const verseVocab = new Set(V.map((x) => x.t));

  let S = tokenize(transcript, { keepRefPunct: true }).filter((x) => !(FILLERS.has(x.t) && !verseVocab.has(x.t)));
  const extracted = extractReference(S);
  S = mergeNumbers(extracted.tokens.filter((x) => x.t !== ':' && x.t !== '-'));

  const ops = V.length ? align(V, S) : S.map((_, j) => ({ op: 'ins', v: [], s: [j] }));
  const peekedSet = new Set(peeked);
  const status = new Array(V.length).fill('missed');
  const said = new Array(V.length).fill(null);
  let lastSaidToken = -1;
  const extraWords = [];
  for (const o of ops) {
    if (o.op === 'match') {
      for (const vi of o.v) status[vi] = 'correct';
      lastSaidToken = Math.max(lastSaidToken, ...o.v);
    } else if (o.op === 'sub') {
      status[o.v[0]] = 'substituted';
      said[o.v[0]] = S[o.s[0]].t;
      lastSaidToken = Math.max(lastSaidToken, o.v[0]);
    } else if (o.op === 'ins') {
      extraWords.push(S[o.s[0]].t);
    }
  }
  // Peeked words count as missed.
  for (let k = 0; k < V.length; k++) {
    if (V[k].src.some((s) => peekedSet.has(s)) && status[k] === 'correct') status[k] = 'missed';
  }
  const matched = status.filter((s) => s === 'correct').length;
  const total = V.length;
  const penalty = Math.min(extraCap, extraWords.length * extraPenalty);
  const score = total ? Math.max(0, Math.min(1, matched / total - penalty)) : 0;

  // Per display word status (worst of its tokens).
  const rank = { correct: 0, missed: 1, substituted: 2 };
  const words = displayWords.map((text) => ({ text, status: 'correct', said: null, tokens: 0 }));
  V.forEach((tok, k) => {
    for (const src of tok.src) {
      const w = words[src];
      w.tokens++;
      if (rank[status[k]] > rank[w.status]) w.status = status[k];
      if (status[k] === 'substituted') w.said = w.said ? `${w.said} ${said[k]}` : said[k];
    }
  });

  let reference = { said: false, correct: null, text: null };
  if (extracted.refs.length) {
    const correct = ref ? extracted.refs.some((r) => sameRef(r, ref)) : null;
    const shown = (ref && extracted.refs.find((r) => sameRef(r, ref))) || extracted.refs[0];
    reference = { said: true, correct, text: formatReference(shown) };
  }

  return {
    score,
    matched,
    total,
    extras: extraWords.length,
    extraWords,
    words: words.map(({ text, status: st, said: sd }) => ({ text, status: st, said: sd })),
    reference,
    lastSaidToken,
    verseTokens: V,
  };
}

/**
 * Display index of the next word not yet said, for the Peek button.
 * Moves past words already peeked. Returns -1 when everything is covered.
 */
export function nextUnsaidWord(result, peeked = []) {
  const V = result.verseTokens;
  let k = result.lastSaidToken + 1;
  const maxPeek = Math.max(-1, ...peeked);
  while (k < V.length && Math.min(...V[k].src) <= maxPeek) k++;
  if (k >= V.length) return -1;
  return Math.min(...V[k].src);
}

export function gradeFromScore(score, thresholds = DEFAULT_THRESHOLDS) {
  if (score >= thresholds.got) return 'got';
  if (score >= thresholds.shaky) return 'shaky';
  return 'missed';
}

export const GRADE_LABELS = { got: 'Got it', shaky: 'Shaky', missed: 'Missed' };
