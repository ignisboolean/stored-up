// Bulk add: one verse per line, "Eph 2:10 ESV — For we are His workmanship…".
// Accepted separators after the reference: — – - | :

import { parseReference } from './reference.js';
import { cleanPastedText } from './text.js';

const LINE_RE = new RegExp(
  '^\\s*' +
    // reference: optional ordinal, book words, chapter[:verse[-verse]]
    '((?:[1-3]|i{1,3}|1st|2nd|3rd|first|second|third)?\\s*[A-Za-z][A-Za-z. ]*?\\.?\\s*\\d{1,3}(?:\\s*[:.]\\s*\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?)?)' +
    // optional translation, possibly in parentheses
    '\\s*(?:\\(?([A-Za-z]{2,6}\\d{0,2})\\)?\\s*)?' +
    // separator
    '(?:—|–|--|-|\\||:)\\s*' +
    '(.+)$',
);

// Something that starts like a reference ("Rom 8:28…") — used to tell a
// malformed verse line apart from a continuation of the previous verse.
const LOOKS_LIKE_REF = /^\s*(?:[1-3]\s*)?[A-Za-z]{2,}\.?\s*\d{1,3}\s*[:.]\s*\d/;

/**
 * Parse bulk text. Returns { entries, errors }.
 * entries: [{ line, reference, ref, translation, text }]
 * errors:  [{ line, input, error }]
 */
export function parseBulk(input, defaultTranslation = 'ESV') {
  const entries = [];
  const errors = [];
  const lines = String(input || '').split(/\r?\n/);
  let lastWasEntry = false; // previous line belonged to a verse (for continuations)
  lines.forEach((raw, idx) => {
    const line = idx + 1;
    if (!raw.trim()) {
      lastWasEntry = false;
      return;
    }
    const wasEntry = lastWasEntry;
    lastWasEntry = false;
    const m = LINE_RE.exec(raw);
    let parsed = null;
    if (m) {
      const r = parseReference(m[1]);
      if (r.ok) {
        let translation = m[2] ? m[2].toUpperCase() : null;
        let text = m[3];
        parsed = {
          line,
          reference: r.display,
          ref: r.ref,
          translation: translation || r.translation || defaultTranslation,
          text: cleanPastedText(text, r.ref),
        };
      } else if (LOOKS_LIKE_REF.test(raw)) {
        errors.push({ line, input: raw.trim(), error: r.error });
        return;
      }
    }
    if (parsed) {
      if (!parsed.text) errors.push({ line, input: raw.trim(), error: 'No verse text after the reference.' });
      else {
        entries.push(parsed);
        lastWasEntry = true;
      }
      return;
    }
    if (LOOKS_LIKE_REF.test(raw)) {
      errors.push({ line, input: raw.trim(), error: 'Couldn’t find the separator (— - | :) between the reference and the text.' });
      return;
    }
    // Continuation of the previous verse (poetry pasted across lines).
    const prev = entries[entries.length - 1];
    if (prev && wasEntry) {
      prev.text = cleanPastedText(prev.text + ' ' + raw, prev.ref);
      lastWasEntry = true;
      return;
    }
    errors.push({ line, input: raw.trim(), error: 'Line doesn’t start with a reference.' });
  });
  return { entries, errors };
}

/**
 * Spread first due dates for bulk-added known verses across the next days.
 * Returns an array of day offsets (1..span), evenly distributed.
 */
export function spreadOffsets(count, rng = Math.random) {
  if (count <= 0) return [];
  const span = count > 30 ? 10 : count > 14 ? 8 : 7;
  const offsets = [];
  for (let i = 0; i < count; i++) offsets.push(1 + Math.floor((i * span) / count));
  // shuffle so neighbouring verses (often from the same week) land on different days
  for (let i = offsets.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [offsets[i], offsets[j]] = [offsets[j], offsets[i]];
  }
  return offsets;
}
