import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSession, arrange, newSession, completeItem, finishSession, effectiveType, todayProgress, validSession, setQuiet, remainingDue } from '../js/core/session.js';
import { addDays } from '../js/core/dates.js';
import { seededRandom } from '../js/core/random.js';
import { makeVerse, makeDoc, TODAY, SAMPLE } from './helpers.js';

const refs = Object.keys(SAMPLE);

function reviewDoc({ due = 6, fresh = 2, extraReview = 2 } = {}) {
  const verses = [];
  refs.slice(0, due).forEach((r, i) =>
    verses.push(makeVerse(r, { stage: 'review', intervalDays: 3 + i, dueDate: addDays(TODAY, -i), lastReviewed: addDays(TODAY, -3 - i) })),
  );
  for (let i = 0; i < extraReview; i++) verses.push(makeVerse(refs[(due + i) % refs.length], { stage: 'review', intervalDays: 10, dueDate: addDays(TODAY, 5) }));
  for (let i = 0; i < fresh; i++) verses.push(makeVerse(refs[i], { id: `new${i}`, createdAt: addDays(TODAY, -1) }));
  return makeDoc(verses);
}

function checkConstraints(items, quiet = false) {
  let typeViolations = 0;
  let verseViolations = 0;
  for (let i = 1; i < items.length; i++) {
    if (items[i].verseId === items[i - 1].verseId) verseViolations++;
    if (i >= 2) {
      const t = (x) => effectiveType(x, quiet);
      if (t(items[i]) === t(items[i - 1]) && t(items[i]) === t(items[i - 2])) typeViolations++;
    }
  }
  return { typeViolations, verseViolations };
}

test('daily queue: due reviews, ladder steps for new verses, address drills', () => {
  const doc = reviewDoc({ due: 3 });
  const items = planSession(doc, TODAY, { rng: seededRandom(1) });
  const ladder = items.filter((i) => i.role === 'ladder');
  assert.equal(ladder.length, 10); // 2 new verses × 5 steps
  const reviews = items.filter((i) => i.role === 'review');
  assert.equal(reviews.length, 3);
  const drills = items.filter((i) => i.role === 'address');
  assert.ok(drills.length >= 2 && drills.length <= 3);
  assert.ok(drills.every((d) => doc.verses.find((v) => v.id === d.verseId).stage === 'review'));
});

test('reviews come first: a second new ladder waits when reviews fill the session', () => {
  const doc = reviewDoc({ due: 6, fresh: 2 });
  const items = planSession(doc, TODAY, { rng: seededRandom(1) });
  assert.equal(items.filter((i) => i.role === 'review').length, 6);
  assert.equal(new Set(items.filter((i) => i.role === 'ladder').map((i) => i.verseId)).size, 1);
  assert.ok(items.length <= 17);
});

test('reviews: most overdue first and capped', () => {
  const doc = reviewDoc({ due: 6, fresh: 0 });
  doc.settings.maxReviewsPerDay = 3;
  const items = planSession(doc, TODAY, { rng: seededRandom(1) });
  const reviewIds = items.filter((i) => i.role === 'review').map((i) => i.verseId);
  assert.equal(reviewIds.length, 3);
  // the three most overdue (relative to interval) were verses 4,5,6 (due 3–5 days ago)
  const chosen = reviewIds.map((id) => doc.verses.find((v) => v.id === id).dueDate).sort();
  assert.deepEqual(chosen, [addDays(TODAY, -5), addDays(TODAY, -4), addDays(TODAY, -3)]);
});

test('new verses per day limits fresh ladders', () => {
  const doc = reviewDoc({ due: 0, fresh: 5, extraReview: 0 });
  doc.settings.newPerDay = 1;
  const items = planSession(doc, TODAY, { rng: seededRandom(2) });
  assert.equal(new Set(items.filter((i) => i.role === 'ladder').map((i) => i.verseId)).size, 1);
});

test('no address drills with fewer than 4 verses', () => {
  const doc = makeDoc([makeVerse('Eph 2:10', { stage: 'review', dueDate: TODAY, intervalDays: 2 }), makeVerse('John 3:16')]);
  const items = planSession(doc, TODAY, { rng: seededRandom(1) });
  assert.equal(items.filter((i) => i.role === 'address').length, 0);
});

test('arrangement rules hold across many seeds', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const doc = reviewDoc({ due: 3 });
    const items = planSession(doc, TODAY, { rng: seededRandom(seed) });
    const { typeViolations, verseViolations } = checkConstraints(items);
    assert.equal(verseViolations, 0, `seed ${seed}: same verse twice in a row`);
    assert.equal(typeViolations, 0, `seed ${seed}: same type 3× in a row`);
    // ladder steps in order, with 1–2 items between when possible
    const gaps = [];
    for (const id of ['new0', 'new1']) {
      const pos = items.map((it, i) => (it.verseId === id && it.role === 'ladder' ? i : -1)).filter((i) => i >= 0);
      const types = pos.map((p) => items[p].type);
      assert.deepEqual(types, ['read', 'pick', 'bank', 'order', 'recite']);
      for (let k = 1; k < pos.length; k++) gaps.push(pos[k] - pos[k - 1] - 1);
    }
    assert.ok(gaps.every((g) => g >= 1), `seed ${seed}: gaps ${gaps}`);
    assert.ok(gaps.filter((g) => g <= 2).length >= gaps.length - 1, `seed ${seed}: gaps ${gaps}`);
  }
});

test('many reviews: some become graded word order so types stay mixed', () => {
  const verses = [];
  for (let i = 0; i < 12; i++) verses.push(makeVerse(refs[i % refs.length], { id: `r${i}`, stage: 'review', intervalDays: 5, dueDate: TODAY }));
  const doc = makeDoc(verses);
  doc.settings.sessionLength = 15;
  for (let seed = 1; seed <= 20; seed++) {
    const items = planSession(doc, TODAY, { rng: seededRandom(seed) });
    assert.equal(checkConstraints(items).typeViolations, 0, `seed ${seed}`);
    assert.ok(items.some((i) => i.role === 'review' && i.type === 'order' && i.hard));
  }
});

test('arrange keeps group order with prev items', () => {
  const its = [
    { id: 'a1', verseId: 'A', type: 'read', group: 'A', order: 0, priority: 0 },
    { id: 'a2', verseId: 'A', type: 'pick', group: 'A', order: 1, priority: 0 },
    { id: 'b', verseId: 'B', type: 'recite', group: null, order: 0, priority: 0 },
    { id: 'c', verseId: 'C', type: 'recite', group: null, order: 0, priority: 0 },
  ];
  for (let seed = 1; seed < 20; seed++) {
    const out = arrange(its, { rng: seededRandom(seed), prev: [{ id: 'z', verseId: 'A', type: 'recite' }] });
    assert.notEqual(out[0].verseId, 'A');
    assert.ok(out.indexOf(its[0]) < out.indexOf(its[1]));
  }
});

function run(doc, scoreFor, { rng = seededRandom(3), quiet = false } = {}) {
  doc = { ...doc, session: newSession(doc, TODAY, { rng, quiet }) };
  let guard = 0;
  while (doc.session.status !== 'done' && guard++ < 200) {
    const it = doc.session.items[doc.session.index];
    const res = scoreFor(it, doc);
    doc = completeItem(doc, doc.session, res, { today: TODAY, rng }).doc;
  }
  return doc;
}

test('a perfect session graduates new verses and reschedules reviews', () => {
  let doc = reviewDoc({ due: 3 });
  doc = run(doc, (it) => (it.role === 'address' ? { correct: true } : { score: 1, errors: 0, items: 10 }));
  for (const id of ['new0', 'new1']) {
    const v = doc.verses.find((x) => x.id === id);
    assert.equal(v.stage, 'review');
    assert.equal(v.dueDate, addDays(TODAY, 1));
  }
  const due = doc.verses.filter((v) => v.stage === 'review' && v.dueDate <= TODAY);
  assert.equal(due.length, 0);
  const { doc: d2, summary } = finishSession(doc, TODAY);
  assert.equal(summary.items, doc.session.items.length);
  assert.equal(summary.accuracy, 1);
  assert.equal(d2.streak.current, 1);
  assert.equal(summary.increased, true);
  // finishing twice does not double count
  const again = finishSession(d2, TODAY);
  assert.equal(again.doc.streak.current, 1);
  assert.equal(again.summary.increased, false);
});

test('a missed review comes back later in the session as word order then recite, without rescheduling again', () => {
  let doc = reviewDoc({ due: 3, fresh: 0, extraReview: 2 });
  let target = null; // the first review shown gets missed
  let firstMiss = true;
  doc = run(doc, (it) => {
    if (it.role === 'address') return { correct: true };
    if (!target && it.role === 'review') target = it.verseId;
    if (it.verseId === target && it.role === 'review' && firstMiss) {
      firstMiss = false;
      return { score: 0.3, errors: 0 };
    }
    return { score: 1, errors: 0, items: 10 };
  });
  const items = doc.session.items;
  const reviewPos = items.findIndex((i) => i.verseId === target && i.role === 'review');
  const repeats = items.filter((i) => i.verseId === target && i.role === 'repeat');
  assert.deepEqual(repeats.map((r) => r.type), ['order', 'recite']);
  assert.ok(items.indexOf(repeats[0]) > reviewPos + 1);
  const v = doc.verses.find((x) => x.id === target);
  assert.equal(v.dueDate, addDays(TODAY, 1)); // Missed -> tomorrow, repeat didn't change it
  assert.equal(v.lapses, 1);
  assert.equal(v.history.filter((h) => h.repeat).length, 2);
});

test('ladder step with >30% errors is repeated once before the next step', () => {
  let doc = reviewDoc({ due: 3, fresh: 1, extraReview: 2 });
  let failedOnce = false;
  doc = run(doc, (it) => {
    if (it.role === 'address') return { correct: true };
    if (it.role === 'ladder' && it.type === 'bank' && !failedOnce) {
      failedOnce = true;
      return { score: 0.5, errors: 5, items: 10 };
    }
    return { score: 1, errors: 0, items: 10 };
  });
  const ladder = doc.session.items.filter((i) => i.verseId === 'new0' && i.role === 'ladder').map((i) => i.type);
  assert.deepEqual(ladder, ['read', 'pick', 'bank', 'bank', 'order', 'recite']);
});

test('failed learning recite keeps the verse in learning, restarting at Word bank', () => {
  let doc = reviewDoc({ due: 0, fresh: 1, extraReview: 4 });
  doc = run(doc, (it) => (it.type === 'recite' ? { score: 0.6 } : it.role === 'address' ? { correct: true } : { score: 1, errors: 0, items: 5 }));
  const v = doc.verses.find((x) => x.id === 'new0');
  assert.equal(v.stage, 'learning');
  assert.equal(v.learningStep, 2);
  // tomorrow it starts at bank
  const tomorrow = addDays(TODAY, 1);
  const items = planSession(doc, tomorrow, { rng: seededRandom(1) }).filter((i) => i.verseId === 'new0');
  assert.deepEqual(items.map((i) => i.type), ['bank', 'order', 'recite']);
});

test('quiet mode swaps recite for word order', () => {
  const doc = reviewDoc();
  let s = newSession(doc, TODAY, { rng: seededRandom(1), quiet: false });
  assert.ok(s.items.some((i) => effectiveType(i, false) === 'recite'));
  s = setQuiet(s, true, seededRandom(2));
  assert.ok(s.items.every((i) => effectiveType(i, true) !== 'recite'));
});

test('session resumes only on the same day; progress counts', () => {
  let doc = reviewDoc();
  doc = { ...doc, session: newSession(doc, TODAY, { rng: seededRandom(1) }) };
  const total = doc.session.items.length;
  doc = completeItem(doc, doc.session, { score: 1, errors: 0, items: 5, correct: true }, { today: TODAY }).doc;
  assert.ok(validSession(doc, TODAY));
  assert.equal(validSession(doc, addDays(TODAY, 1)), null);
  assert.deepEqual(todayProgress(doc, TODAY), { done: 1, total });
});

test('extra practice uses least recently seen verses and only reschedules misses', () => {
  const doc = reviewDoc({ due: 0, fresh: 0, extraReview: 0 });
  doc.verses = refs.slice(0, 6).map((r, i) => makeVerse(r, { id: `x${i}`, stage: 'review', intervalDays: 10, dueDate: addDays(TODAY, 5), lastReviewed: addDays(TODAY, -i) }));
  assert.equal(remainingDue(doc, TODAY), 0);
  const items = planSession(doc, TODAY, { rng: seededRandom(1), kind: 'extra' });
  const extras = items.filter((i) => i.role === 'extra');
  assert.ok(extras.length >= 4);
  let d = { ...doc, session: { ...newSession(doc, TODAY, { kind: 'extra', rng: seededRandom(1) }) } };
  while (d.session.status !== 'done') {
    const it = d.session.items[d.session.index];
    d = completeItem(d, d.session, it.role === 'address' ? { correct: true } : { score: 1 }, { today: TODAY }).doc;
  }
  assert.ok(d.verses.every((v) => v.dueDate === addDays(TODAY, 5)));
});

test('address drill answered with a hint counts as Shaky and as a missed address', () => {
  let doc = reviewDoc({ due: 0, fresh: 0, extraReview: 0 });
  doc.verses = refs.slice(0, 5).map((r, i) => makeVerse(r, { id: `a${i}`, stage: 'review', intervalDays: 5, dueDate: TODAY }));
  doc = { ...doc, session: newSession(doc, TODAY, { rng: seededRandom(4) }) };
  let it;
  while ((it = doc.session.items[doc.session.index]).role !== 'address') {
    doc = completeItem(doc, doc.session, { score: 1 }, { today: TODAY }).doc;
  }
  const r = completeItem(doc, doc.session, { correct: true, hinted: true }, { today: TODAY });
  assert.equal(r.grade, 'shaky');
  const v = r.doc.verses.find((x) => x.id === it.verseId);
  assert.deepEqual(v.addressStats, { seen: 1, missed: 1 });
  assert.equal(v.history.at(-1).score, 0.5);
});
