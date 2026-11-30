import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, migrate, STORAGE_KEY } from '../js/storage.js';
import { exportJSON, validateImport, mergeDocs } from '../js/core/backup.js';
import { DOC_VERSION } from '../js/core/model.js';
import { makeVerse, makeDoc, memoryStorage, TODAY } from './helpers.js';

test('load returns a fresh document when nothing is stored', () => {
  const doc = load(memoryStorage(), TODAY);
  assert.equal(doc.version, DOC_VERSION);
  assert.deepEqual(doc.verses, []);
  assert.equal(doc.settings.newPerDay, 2);
});

test('save then load round-trips', () => {
  const store = memoryStorage();
  const doc = makeDoc([makeVerse('Eph 2:10')]);
  save(store, doc);
  const back = load(store, TODAY);
  assert.deepEqual(back.verses, doc.verses);
});

test('migrate fills missing fields from older/partial data', () => {
  const doc = migrate({ verses: [{ reference: 'Eph 2:10', ref: { book: 'Ephesians', chapter: 2, verseStart: 10, verseEnd: 10 }, text: 'For we are' }], settings: { newPerDay: 3 } }, TODAY);
  assert.equal(doc.version, DOC_VERSION);
  assert.equal(doc.settings.newPerDay, 3);
  assert.equal(doc.settings.sessionLength, 15);
  assert.equal(doc.settings.thresholds.got, 0.95);
  const v = doc.verses[0];
  assert.equal(v.ease, 2.5);
  assert.deepEqual(v.addressStats, { seen: 0, missed: 0 });
  assert.ok(Array.isArray(v.keyWordIndices));
});

test('corrupt JSON is preserved and a fresh doc returned', () => {
  const store = memoryStorage();
  store.setItem(STORAGE_KEY, '{not json');
  const doc = load(store, TODAY);
  assert.deepEqual(doc.verses, []);
  assert.ok([...store.map.keys()].some((k) => k.startsWith(`${STORAGE_KEY}.corrupt.`)));
});

test('newer document versions are refused', () => {
  assert.throws(() => migrate({ version: DOC_VERSION + 1 }, TODAY));
});

test('export -> validate round-trip, session excluded', () => {
  const doc = makeDoc([makeVerse('Eph 2:10'), makeVerse('John 3:16')]);
  doc.session = { foo: 1 };
  const json = exportJSON(doc);
  assert.ok(!JSON.parse(json).session);
  const r = validateImport(json, TODAY);
  assert.ok(r.ok);
  assert.equal(r.doc.verses.length, 2);
  assert.equal(r.doc.verses[0].text, doc.verses[0].text);
});

test('validateImport rejects junk and skips broken verses', () => {
  assert.equal(validateImport('nope', TODAY).ok, false);
  assert.equal(validateImport('[]', TODAY).ok, false);
  assert.equal(validateImport('{"app":"other","verses":[]}', TODAY).ok, false);
  const r = validateImport(JSON.stringify({ verses: [{ reference: 'Rom 8:28', text: 'And we know' }, { text: '' }, { reference: 'Nope 1:1', text: 'x' }] }), TODAY);
  assert.ok(r.ok);
  assert.equal(r.doc.verses.length, 1);
  assert.equal(r.doc.verses[0].reference, 'Romans 8:28');
  assert.equal(r.warnings.length, 2);
});

test('merge matches on reference + translation and keeps the newer schedule', () => {
  const local = makeDoc([
    makeVerse('Eph 2:10', { lastReviewed: '2026-11-20', intervalDays: 5, history: [{ date: '2026-11-20', exercise: 'recite', score: 1, grade: 'got' }] }),
  ]);
  local.streak.practicedDays = ['2026-11-28', '2026-11-29'];
  const incoming = makeDoc([
    makeVerse('Eph 2:10', { lastReviewed: '2026-11-25', intervalDays: 12, history: [{ date: '2026-11-25', exercise: 'recite', score: 1, grade: 'got' }] }),
    makeVerse('Eph 2:10', { translation: 'NIV' }),
    makeVerse('John 3:16'),
  ]);
  incoming.streak.practicedDays = ['2026-11-27'];
  const { doc, added, updated } = mergeDocs(local, incoming, TODAY);
  assert.equal(added, 2);
  assert.equal(updated, 1);
  assert.equal(doc.verses.length, 3);
  const eph = doc.verses.find((v) => v.translation === 'ESV' && v.reference === 'Ephesians 2:10');
  assert.equal(eph.intervalDays, 12);
  assert.equal(eph.id, local.verses[0].id);
  assert.equal(eph.history.length, 2);
  assert.equal(doc.streak.current, 3);
});
