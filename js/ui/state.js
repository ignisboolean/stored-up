// App state: the single persisted document plus helpers.

import { load, save } from '../storage.js';
import { todayStr } from '../core/dates.js';
import { reconcileStreak } from '../core/streak.js';
import { ensureDaily, finishSession } from '../core/session.js';
import { toast } from './dom.js';

let doc = null;

export const today = () => todayStr();

export function initState() {
  const t = today();
  try {
    doc = load(window.localStorage, t);
  } catch (e) {
    console.error(e);
    toast(e.message || 'Could not load saved data.');
    throw e;
  }
  refreshDay();
}

/** Bring daily counters and the streak up to date (app open, returning to foreground). */
export function refreshDay() {
  const t = today();
  let d = ensureDaily(doc, t);
  // A session finished but not credited (app closed on the last item) still counts today.
  if (d.session && d.session.status === 'done' && !d.session.streakCredited && d.session.date === t && d.session.kind !== 'practice') {
    d = finishSession(d, t).doc;
  }
  d = { ...d, streak: reconcileStreak(d.streak, t) };
  setDoc(d);
}

export function getDoc() {
  return doc;
}

export function setDoc(next) {
  doc = next;
  try {
    save(window.localStorage, doc);
  } catch (e) {
    console.error(e);
    toast('Couldn’t save — storage may be full. Export a backup.');
  }
}

export function update(fn) {
  setDoc(fn(doc));
  return doc;
}

export function updateSettings(patch) {
  return update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
}

export function updateVerse(id, fn) {
  return update((d) => ({ ...d, verses: d.verses.map((v) => (v.id === id ? fn(v) : v)) }));
}
