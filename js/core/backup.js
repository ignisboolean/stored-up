// Export / import of all data as JSON.

import { verseKey, normalizeVerse, DOC_VERSION } from './model.js';
import { recomputeStreak } from './streak.js';
import { parseReference } from './reference.js';

export const EXPORT_APP = 'stored-up';

export function exportJSON(doc, now = new Date()) {
  const { session, ...rest } = doc; // in-progress session is device-local
  return JSON.stringify({ app: EXPORT_APP, exportedAt: now.toISOString(), ...rest }, null, 2);
}

export function backupFilename(today) {
  return `stored-up-backup-${today}.json`;
}

/**
 * Validate an import. Returns { ok, doc, errors, warnings } where doc is a
 * plain object (not yet migrated) with a cleaned `verses` array.
 */
export function validateImport(text, today) {
  let data;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    return { ok: false, errors: ['That isn’t valid JSON.'] };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['Expected a backup object.'] };
  if (data.app && data.app !== EXPORT_APP) return { ok: false, errors: [`This backup is from “${data.app}”, not this app.`] };
  if (!Array.isArray(data.verses)) return { ok: false, errors: ['No verses found in this backup.'] };
  if (Number.isInteger(data.version) && data.version > DOC_VERSION) {
    return { ok: false, errors: ['This backup is from a newer version of the app. Update the app first.'] };
  }
  const warnings = [];
  const verses = [];
  data.verses.forEach((v, i) => {
    if (!v || typeof v.text !== 'string' || !v.text.trim()) {
      warnings.push(`Verse ${i + 1} has no text and was skipped.`);
      return;
    }
    let ref = v.ref;
    if (!ref || !ref.book || !Number.isInteger(ref.chapter)) {
      const p = parseReference(v.reference || '');
      if (!p.ok) {
        warnings.push(`Verse ${i + 1} (“${v.reference || '?'}”) has an unreadable reference and was skipped.`);
        return;
      }
      ref = p.ref;
    }
    verses.push(normalizeVerse({ ...v, ref }, today));
  });
  const { app, exportedAt, ...doc } = data;
  return { ok: true, doc: { ...doc, verses }, errors: [], warnings, exportedAt };
}

function mergeHistory(a = [], b = []) {
  const seen = new Set();
  const out = [];
  for (const h of [...a, ...b]) {
    const k = `${h.date}|${h.exercise}|${h.score}|${h.grade}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

/**
 * Merge an imported document into the current one, matching verses on
 * reference + translation. For matches, the copy reviewed more recently keeps
 * its schedule; histories are combined. Settings stay as they are on this device.
 */
export function mergeDocs(current, incoming, today) {
  const byKey = new Map(current.verses.map((v) => [verseKey(v), v]));
  let added = 0;
  let updated = 0;
  for (const inc of incoming.verses) {
    const k = verseKey(inc);
    const cur = byKey.get(k);
    if (!cur) {
      // avoid id clashes with an unrelated local verse
      const clash = current.verses.some((v) => v.id === inc.id);
      byKey.set(k, clash ? { ...inc, id: `${inc.id}-i` } : inc);
      added++;
      continue;
    }
    const newer = (inc.lastReviewed || '') > (cur.lastReviewed || '') ? inc : cur;
    byKey.set(k, { ...newer, id: cur.id, history: mergeHistory(cur.history, inc.history) });
    updated++;
  }
  const cs = current.streak;
  const is = incoming.streak || {};
  const streak = recomputeStreak(
    [...(cs.practicedDays || []), ...(is.practicedDays || [])],
    [...(cs.frozenDays || []), ...(is.frozenDays || [])],
    Math.max(cs.freezes || 0, is.freezes || 0),
    today,
  );
  streak.longest = Math.max(streak.longest, cs.longest || 0, is.longest || 0);
  return { doc: { ...current, verses: [...byKey.values()], streak }, added, updated };
}
