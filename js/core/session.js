// Daily session: building the queue, arranging it, and applying results.

import { daysBetween } from './dates.js';
import { LADDER } from './model.js';
import { applyGrade, applyLearningStep, recordPractice } from './scheduler.js';
import { gradeFromScore } from './matcher.js';
import { recordPracticeDay } from './streak.js';
import { weightedPick, randomId } from './random.js';

export const ADDRESS_MIN_VERSES = 4;
export const MIN_REVIEWS_PER_SESSION = 5;
export const LADDER_ERROR_REPEAT = 0.3;

/** In quiet mode recite becomes word order with distractors. */
export function effectiveType(item, quiet) {
  return quiet && item.type === 'recite' ? 'order' : item.type;
}

/** Distractor tiles for graded word order (quiet reviews / hard order). */
export function orderDistractors(verse, item, quiet) {
  const graded = item.type === 'recite' || item.hard;
  if (!graded || !(quiet || item.hard)) return 0;
  if (verse.stage === 'learning') return 1;
  return Math.min(3, 1 + Math.floor((verse.intervalDays || 0) / 10));
}

function item(fields) {
  const o = { repeat: false, hard: false, priority: 0, ...fields };
  if (!o.id) o.id = randomId();
  return o;
}

export function dueReviews(doc, today) {
  return doc.verses
    .filter((v) => v.stage === 'review' && v.dueDate <= today)
    .map((v) => ({ v, ratio: daysBetween(v.dueDate, today) / Math.max(1, v.intervalDays || 1) }))
    .sort((a, b) => b.ratio - a.ratio || (a.v.dueDate < b.v.dueDate ? -1 : 1))
    .map((x) => x.v);
}

function introducedToday(doc, today) {
  return doc.verses.filter((v) => v.history?.[0]?.date === today && v.history[0].exercise === 'read').length;
}

function reviewsDoneToday(doc, today) {
  let n = 0;
  for (const v of doc.verses) for (const h of v.history || []) if (h.date === today && h.review) n++;
  return n;
}

export function learningAvailable(doc, today) {
  const due = doc.verses.filter((v) => v.stage === 'learning' && v.dueDate <= today);
  const inProgress = due.filter((v) => v.history.length > 0).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const fresh = due.filter((v) => v.history.length === 0).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const slots = Math.max(0, doc.settings.newPerDay - introducedToday(doc, today));
  const cap = Math.max(1, doc.settings.newPerDay) + 1;
  return [...inProgress, ...fresh.slice(0, slots)].slice(0, cap);
}

/** How much is left to do today (for "Keep going"). */
export function remainingDue(doc, today) {
  const reviewCap = Math.max(0, doc.settings.maxReviewsPerDay - reviewsDoneToday(doc, today));
  return Math.min(dueReviews(doc, today).length, reviewCap) + learningAvailable(doc, today).length;
}

function addressItems(doc, rng, count, excludeIds = new Set()) {
  if (doc.verses.length < ADDRESS_MIN_VERSES) return [];
  let candidates = doc.verses.filter((v) => v.stage === 'review' && !excludeIds.has(v.id));
  if (candidates.length < count) candidates = doc.verses.filter((v) => v.stage === 'review');
  const out = [];
  const pool = candidates.slice();
  while (out.length < count && pool.length) {
    // favour verses whose address is often missed
    const v = weightedPick(pool, (x) => (x.addressStats.missed + 1) / (x.addressStats.seen + 2), rng);
    pool.splice(pool.indexOf(v), 1);
    out.push(item({ verseId: v.id, type: rng() < 0.5 ? 'addrRef' : 'addrText', role: 'address', group: null, order: 0, priority: 0.2 }));
  }
  return out;
}

/** Keep recite from dominating: convert some reviews to graded hard word order. */
function balanceReviewTypes(items) {
  let recites = items.filter((i) => i.type === 'recite').length;
  let others = items.length - recites;
  // Leave slack (≤ 2 per separator) so the arranger can always mix types.
  const reviews = items.filter((i) => i.type === 'recite' && (i.role === 'review' || i.role === 'extra'));
  for (let k = reviews.length - 1; k >= 0 && recites > 2 * others; k -= 2) {
    reviews[k].type = 'order';
    reviews[k].hard = true;
    recites--;
    others++;
  }
  for (let k = reviews.length - 2; k >= 0 && recites > 2 * others; k -= 2) {
    if (reviews[k].type !== 'recite') continue;
    reviews[k].type = 'order';
    reviews[k].hard = true;
    recites--;
    others++;
  }
  return items;
}

function ladderItems(v) {
  const out = [];
  const start = Math.min(v.learningStep || 0, LADDER.length - 1);
  for (let k = start; k < LADDER.length; k++) {
    out.push(item({ verseId: v.id, type: LADDER[k], role: 'ladder', group: v.id, order: k, priority: 0.6 }));
  }
  return out;
}

/**
 * Build a session.
 * kind: 'daily' (due + new + address drills) or 'extra' (least recently seen).
 * Reviews come first: a further new-verse ladder joins only if it still fits
 * the session length; otherwise it waits for "Keep going".
 */
export function planSession(doc, today, { rng = Math.random, kind = 'daily', quiet = false } = {}) {
  const s = doc.settings;
  const budget = Math.max(5, s.sessionLength || 15);
  let items = [];

  if (kind === 'extra') {
    const pool = doc.verses
      .filter((v) => v.stage === 'review')
      .sort((a, b) => ((a.lastReviewed || '') < (b.lastReviewed || '') ? -1 : 1))
      .slice(0, Math.min(10, budget - 2));
    pool.forEach((v, k) =>
      items.push(item({ verseId: v.id, type: k % 2 ? 'order' : 'recite', hard: k % 2 === 1, role: 'extra', group: null, order: 0, priority: 1 - k / pool.length })),
    );
    items.push(...addressItems(doc, rng, 2));
    balanceReviewTypes(items);
    return arrange(items, { rng, quiet });
  }

  const due = dueReviews(doc, today);
  const reviewCap = Math.max(0, s.maxReviewsPerDay - reviewsDoneToday(doc, today));
  const reviewsWanted = Math.min(due.length, reviewCap);
  const reviewing = doc.verses.filter((v) => v.stage === 'review').length;
  const drillCount = doc.verses.length >= ADDRESS_MIN_VERSES && reviewing > 0 ? (rng() < 0.5 ? 2 : 3) : 0;

  // Learning ladders (whole ladders)
  const learning = learningAvailable(doc, today);
  learning.forEach((v, k) => {
    const steps = ladderItems(v);
    const projected = items.length + steps.length + drillCount + Math.min(reviewsWanted, MIN_REVIEWS_PER_SESSION + 1);
    if (k === 0 || projected <= budget + 2) items.push(...steps);
  });

  const room = budget - items.length - drillCount;
  const nReviews = Math.min(reviewsWanted, Math.max(room, MIN_REVIEWS_PER_SESSION));
  due.slice(0, nReviews).forEach((v, k) => {
    items.push(item({ verseId: v.id, type: 'recite', role: 'review', group: null, order: 0, priority: 1 - k / Math.max(1, nReviews) }));
  });

  if (items.length) {
    const reviewIds = new Set(due.slice(0, nReviews).map((v) => v.id));
    items.push(...addressItems(doc, rng, drillCount, reviewIds));
  }
  balanceReviewTypes(items);
  return arrange(items, { rng, quiet });
}

function arrangeOnce(items, { rng, quiet, prev }) {
  const groups = new Map();
  for (const it of items) {
    const g = it.group || `solo:${it.id}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
  for (const list of groups.values()) list.sort((a, b) => a.order - b.order);
  const t = (x) => effectiveType(x, quiet);
  const typeLeft = new Map();
  for (const it of items) typeLeft.set(t(it), (typeLeft.get(t(it)) || 0) + 1);

  const seq = [];
  const all = [...prev];
  const lastPos = new Map();
  prev.forEach((it, i) => lastPos.set(it.group || `solo:${it.id}`, i));

  while (groups.size) {
    const heads = [...groups.entries()].map(([g, list]) => ({ g, it: list[0], left: list.length }));
    const n = all.length;
    const last = all[n - 1];
    const last2 = all[n - 2];
    const sameVerse = (h) => last && h.it.verseId === last.verseId;
    const triple = (h) => last && last2 && t(last) === t(h.it) && t(last2) === t(h.it);
    let pool = heads.filter((h) => !sameVerse(h) && !triple(h));
    if (!pool.length) pool = heads.filter((h) => !sameVerse(h));
    if (!pool.length) pool = heads;
    let best = null;
    let bestScore = -Infinity;
    for (const h of pool) {
      let score = h.it.priority + rng() * 1.5;
      // use up abundant types early so they don't pile up at the end
      score += (typeLeft.get(t(h.it)) || 0) * 0.35;
      if (last && t(last) === t(h.it)) score -= 0.8;
      if (lastPos.has(h.g)) {
        const gap = n - lastPos.get(h.g) - 1;
        if (gap >= 2) score += 10;
        else if (gap === 1) score += 2;
      } else if (h.left > 1) {
        score += h.left * 0.6; // long chains should start early
      }
      if (score > bestScore) {
        bestScore = score;
        best = h;
      }
    }
    const list = groups.get(best.g);
    const chosen = list.shift();
    if (!list.length) groups.delete(best.g);
    lastPos.set(best.g, all.length);
    typeLeft.set(t(chosen), typeLeft.get(t(chosen)) - 1);
    all.push(chosen);
    seq.push(chosen);
  }
  return seq;
}

function penalty(seq, { quiet, prev }) {
  const all = [...prev, ...seq];
  const t = (x) => effectiveType(x, quiet);
  let p = 0;
  const lastPos = new Map();
  all.forEach((it, i) => {
    if (i >= prev.length) {
      if (i > 0 && all[i - 1].verseId === it.verseId) p += 100;
      if (i > 1 && t(all[i - 1]) === t(it) && t(all[i - 2]) === t(it)) p += 30;
      if (it.group && lastPos.has(it.group)) {
        const gap = i - lastPos.get(it.group) - 1;
        if (gap > 2) p += gap - 2;
      }
    }
    if (it.group) lastPos.set(it.group, i);
  });
  return p;
}

/**
 * Arrange items:
 *  - a group's items (one verse's ladder) stay in order, ideally 1–2 items apart
 *  - never the same verse twice in a row (when avoidable)
 *  - never the same exercise type more than twice in a row (when avoidable)
 * `prev` = items already shown (for continuity when re-arranging mid-session).
 * Randomized greedy, best of several attempts.
 */
export function arrange(items, { rng = Math.random, quiet = false, prev = [] } = {}) {
  let best = null;
  let bestP = Infinity;
  for (let attempt = 0; attempt < 40; attempt++) {
    const seq = arrangeOnce(items, { rng, quiet, prev });
    const p = penalty(seq, { quiet, prev });
    if (p < bestP) {
      best = seq;
      bestP = p;
      if (p === 0) break;
    }
  }
  return best || [];
}

export function newSession(doc, today, { rng = Math.random, kind = 'daily', quiet = doc.settings.quietDefault } = {}) {
  return {
    id: randomId(rng),
    date: today,
    kind,
    quiet: !!quiet,
    items: planSession(doc, today, { rng, kind, quiet }),
    index: 0,
    results: [],
    status: 'ready', // 'ready' | 'active' | 'done'
    streakCredited: false,
  };
}

/**
 * "Practice now" for one verse. Learning verses continue their ladder;
 * review verses get word bank → word order → recite as extra practice
 * (only a Missed recite changes the schedule).
 */
export function practiceSession(verse, today, { quiet = false } = {}) {
  let items;
  if (verse.stage === 'learning') items = ladderItems(verse);
  else {
    items = [
      item({ verseId: verse.id, type: 'bank', role: 'practice', group: verse.id, order: 0 }),
      item({ verseId: verse.id, type: 'order', role: 'practice', group: verse.id, order: 1 }),
      item({ verseId: verse.id, type: 'recite', role: 'extra', group: verse.id, order: 2 }),
    ];
  }
  return { id: randomId(), date: today, kind: 'practice', quiet, items, index: 0, results: [], status: 'active', streakCredited: true };
}

/** Toggle quiet mode and re-arrange whatever hasn't been shown yet. */
export function setQuiet(session, quiet, rng = Math.random) {
  const done = session.items.slice(0, session.index);
  const rest = session.items.slice(session.index);
  return { ...session, quiet, items: [...done, ...arrange(rest, { rng, quiet, prev: done })] };
}

export function ensureDaily(doc, today) {
  if (doc.daily?.date === today) return doc;
  return { ...doc, daily: { date: today, itemsDone: 0, correct: 0, sessionsDone: 0 } };
}

/** Saved sessions only resume on the same day. */
export function validSession(doc, today) {
  const s = doc.session;
  return s && s.date === today && s.status !== 'done' && Array.isArray(s.items) && s.index < s.items.length ? s : null;
}

export function todayProgress(doc, today) {
  const d = doc.daily?.date === today ? doc.daily : { itemsDone: 0 };
  const s = validSession(doc, today);
  const remaining = s ? s.items.length - s.index : 0;
  return { done: d.itemsDone, total: d.itemsDone + remaining };
}

function replaceVerse(doc, v) {
  return { ...doc, verses: doc.verses.map((x) => (x.id === v.id ? v : x)) };
}

/**
 * Apply the result of the current item and advance.
 * result: { score (0..1), errors, items, override ('got'), exercise, correct (address),
 *           refSaid, refCorrect }
 * Returns { doc, session, grade, inserted }.
 */
export function completeItem(doc, session, result, { today, rng = Math.random } = {}) {
  const it = session.items[session.index];
  const t = doc.settings.thresholds;
  const verse = doc.verses.find((v) => v.id === it.verseId);
  const exercise = result.exercise || effectiveType(it, session.quiet);
  const score = result.score ?? null;
  const inserted = [];
  let grade = null;
  let v = verse;

  if (verse) {
    const refExtra = result.refSaid ? { refOk: !!result.refCorrect } : {};
    if (it.role === 'ladder') {
      if (it.type === 'recite') {
        v = applyLearningStep(verse, 'recite', { today, score: result.override === 'got' ? 1 : score, learnPass: t.learnPass, exercise });
        grade = v.history[v.history.length - 1].grade;
      } else {
        v = applyLearningStep(verse, it.type, { today, score, errors: result.errors || 0, exercise });
        const rate = result.items ? (result.errors || 0) / result.items : 0;
        if (rate > LADDER_ERROR_REPEAT && !it.repeat) {
          inserted.push(item({ ...it, id: undefined, repeat: true, order: it.order + 0.5 }));
        }
      }
    } else if (it.role === 'review' || it.role === 'extra') {
      grade = result.override || gradeFromScore(score, t);
      v = applyGrade(verse, grade, { today, score, exercise, rng, mode: it.role === 'extra' ? 'extra' : 'review', extra: { review: it.role === 'review', ...refExtra } });
      if (grade === 'missed' && it.role === 'review' && !it.repeat) {
        const g = `${verse.id}:again`;
        inserted.push(item({ verseId: verse.id, type: 'order', role: 'repeat', group: g, order: 0, priority: 0.3 }));
        inserted.push(item({ verseId: verse.id, type: 'recite', role: 'repeat', group: g, order: 1, priority: 0.3 }));
      }
    } else if (it.role === 'practice') {
      v = recordPractice(verse, { today, exercise, score, grade: null, extra: { practice: true } });
    } else if (it.role === 'repeat') {
      grade = it.type === 'recite' || it.hard ? result.override || gradeFromScore(score, t) : null;
      v = recordPractice(verse, { today, exercise, score, grade, extra: { repeat: true, ...refExtra } });
    } else if (it.role === 'address') {
      // A right answer after a hint counts as Shaky, and the address stays "often missed".
      grade = result.correct ? (result.hinted ? 'shaky' : 'got') : 'missed';
      const s = result.correct ? (result.hinted ? 0.5 : 1) : 0;
      v = recordPractice(verse, { today, exercise, score: s, grade, extra: result.hinted ? { hinted: true } : {} });
      const missed = !result.correct || result.hinted ? 1 : 0;
      v.addressStats = { seen: v.addressStats.seen + 1, missed: v.addressStats.missed + missed };
    }
    if (result.refSaid && it.role !== 'address') {
      v = { ...v, addressStats: { seen: v.addressStats.seen + 1, missed: v.addressStats.missed + (result.refCorrect ? 0 : 1) } };
    }
    doc = replaceVerse(doc, v);
  }

  doc = ensureDaily(doc, today);
  const good = grade ? grade !== 'missed' : (result.errors || 0) === 0;
  doc = { ...doc, daily: { ...doc.daily, itemsDone: doc.daily.itemsDone + 1, correct: doc.daily.correct + (good ? 1 : 0) } };

  let next = {
    ...session,
    status: 'active',
    index: session.index + 1,
    results: [...session.results, { itemId: it.id, verseId: it.verseId, type: exercise, score, grade, errors: result.errors || 0, good }],
  };
  if (inserted.length) {
    const done = next.items.slice(0, next.index);
    const rest = next.items.slice(next.index);
    next.items = [...done, ...arrange([...rest, ...inserted], { rng, quiet: session.quiet, prev: done })];
  }
  if (next.index >= next.items.length) next.status = 'done';
  return { doc: { ...doc, session: next }, session: next, grade, inserted };
}

/** Finish the session: credit the streak once. Returns { doc, summary }. */
export function finishSession(doc, today) {
  const s = doc.session;
  const results = s?.results || [];
  const accuracyPct = results.length ? results.filter((r) => r.good).length / results.length : 0;
  let streakResult = { increased: false, earnedFreeze: false };
  let streak = doc.streak;
  const before = streak.current;
  if (s && !s.streakCredited) {
    streakResult = recordPracticeDay(streak, today);
    streak = streakResult.streak;
  }
  doc = ensureDaily(doc, today);
  doc = {
    ...doc,
    streak,
    daily: { ...doc.daily, sessionsDone: doc.daily.sessionsDone + (s && !s.streakCredited ? 1 : 0) },
    session: s ? { ...s, status: 'done', streakCredited: true } : s,
  };
  return {
    doc,
    summary: {
      items: results.length,
      accuracy: accuracyPct,
      streakBefore: before,
      streakAfter: streak.current,
      increased: streakResult.increased,
      earnedFreeze: streakResult.earnedFreeze,
      moreDue: remainingDue(doc, today),
    },
  };
}

