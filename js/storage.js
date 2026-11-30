// Persistence: one versioned JSON document in localStorage.
// Kept behind load/save/migrate so it can move to IndexedDB later.

import { defaultDoc, normalizeVerse, defaultSettings, defaultStreak, DOC_VERSION } from './core/model.js';

export const STORAGE_KEY = 'storedUp';

/**
 * Upgrade any older (or partial) document to the current shape.
 * Add a `case` per version bump; each step must be idempotent.
 */
export function migrate(raw, today) {
  if (!raw || typeof raw !== 'object') return defaultDoc(today);
  let doc = { ...raw };
  const from = Number.isInteger(doc.version) ? doc.version : 0;
  if (from > DOC_VERSION) throw new Error(`Data is from a newer version of the app (v${from}).`);
  // v0 -> v1: fill defaults for anything missing.
  const base = defaultDoc(today);
  doc = {
    ...base,
    ...doc,
    settings: { ...defaultSettings(), ...(doc.settings || {}), thresholds: { ...defaultSettings().thresholds, ...(doc.settings?.thresholds || {}) } },
    streak: { ...defaultStreak(), ...(doc.streak || {}) },
    daily: { ...base.daily, ...(doc.daily || {}) },
    meta: { ...base.meta, ...(doc.meta || {}) },
    verses: Array.isArray(doc.verses) ? doc.verses.filter((v) => v && v.text).map((v) => normalizeVerse(v, today)) : [],
  };
  doc.version = DOC_VERSION;
  return doc;
}

/** backend: anything with getItem/setItem (localStorage, or a stub in tests). */
export function load(backend, today) {
  let raw = null;
  try {
    const json = backend.getItem(STORAGE_KEY);
    raw = json ? JSON.parse(json) : null;
  } catch (e) {
    console.error('Could not read saved data', e);
    // keep the unreadable copy so nothing is lost
    try {
      backend.setItem(`${STORAGE_KEY}.corrupt.${Date.now()}`, backend.getItem(STORAGE_KEY));
    } catch {}
  }
  return migrate(raw, today);
}

export function save(backend, doc) {
  backend.setItem(STORAGE_KEY, JSON.stringify(doc));
}

/** Ask the browser not to evict our storage. Safe to call repeatedly. */
export async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted?.()) return true;
      return await navigator.storage.persist();
    }
  } catch {}
  return false;
}
