// Session runner: start screen → one exercise per screen → complete.

import { h, icon, progressBar, toggleRow , fill } from './dom.js';
import { go, onLeave } from './nav.js';
import { getDoc, setDoc, today } from './state.js';
import { effectiveType, orderDistractors, completeItem, finishSession, newSession, setQuiet, practiceSession } from '../core/session.js';
import { buildPool } from '../core/distractors.js';
import { buildPick, buildBank, buildOrder, buildAddrRef, buildAddrText } from '../core/exercises.js';
import { gradeFromScore } from '../core/matcher.js';
import { opening } from '../core/text.js';
import { slipsText } from '../core/exercises.js';

const CONTENT_TYPES = new Set(['pick', 'bank', 'order', 'recite']);
import { renderSayReference, renderRead, renderPick, renderBank, renderOrder, renderAddrRef, renderAddrText } from './exercises.js';
import { renderRecite } from './recite.js';
import { streakCelebration } from './celebrate.js';

const PRAISE = ['Nicely done.', 'Well remembered.', 'That’s it.', 'Beautiful.', 'Right on.', 'Steady and sure.', 'Good work.'];
const praise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

export function renderSession({ practiceId = null } = {}) {
  const t = today();
  const root = h('div', { class: 'session' });
  let cleanups = [];
  const runCleanups = () => {
    cleanups.forEach((f) => {
      try {
        f();
      } catch {}
    });
    cleanups = [];
  };
  onLeave(runCleanups);

  // Practice-now sessions live in memory so they don't disturb today's saved session.
  let practice = null;
  if (practiceId) {
    const v = getDoc().verses.find((x) => x.id === practiceId);
    if (!v) {
      go('#/library');
      return root;
    }
    practice = practiceSession(v, t, { quiet: getDoc().settings.quietDefault });
  }
  const getSession = () => practice || getDoc().session;
  const saveSession = (s) => {
    if (practice) practice = s;
    else setDoc({ ...getDoc(), session: s });
  };
  const exit = () => go(practice ? `#/verse/${encodeURIComponent(practiceId)}` : '#/');

  const topBar = (fraction) =>
    h(
      'div',
      { class: 'session-top' },
      h('button', { class: 'icon-btn', 'aria-label': 'Close session', onclick: exit }, icon('close')),
      progressBar(fraction),
    );

  // ---------- start screen ----------
  const startScreen = (s) => {
    const n = s.items.length;
    const title = s.kind === 'extra' ? 'Extra practice' : getDoc().daily.sessionsDone > 0 ? 'Keep going' : 'Today’s session';
    const info = h('p', { class: 'muted' });
    const setInfo = (sess) => {
      const recites = sess.items.filter((i) => effectiveType(i, sess.quiet) === 'recite').length;
      info.textContent = `${n} item${n === 1 ? '' : 's'} · about ${Math.max(2, Math.round(n * 0.4))} min${recites ? ` · ${recites} to recite aloud` : ''}`;
    };
    setInfo(s);
    fill(root, 
      topBar(0),
      h(
        'div',
        { class: 'session-body' },
        h('h1', null, title),
        info,
        h('div', { class: 'card soft' }, toggleRow('Can’t talk right now', s.quiet, (q) => {
          const next = setQuiet(getSession(), q);
          saveSession(next);
          setInfo(next);
        }, 'Swap reciting aloud for word order.')),
        h('div', { class: 'spacer' }),
        h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary btn-big', onclick: () => { saveSession({ ...getSession(), status: 'active' }); renderItem(); } }, 'Begin')),
      ),
    );
  };

  // ---------- one item ----------
  let saidRefFor = null; // item id whose "Say the reference" screen was already shown
  const renderItem = () => {
    runCleanups();
    const s = getSession();
    if (!s || s.index >= s.items.length) return complete();
    const it = s.items[s.index];
    const doc = getDoc();
    const verse = doc.verses.find((v) => v.id === it.verseId);
    if (!verse) {
      // verse deleted mid-session: skip it
      const items = s.items.filter((x) => x.verseId !== it.verseId || s.items.indexOf(x) < s.index);
      saveSession({ ...s, items, status: s.index >= items.length ? 'done' : s.status });
      return renderItem();
    }
    const type = effectiveType(it, s.quiet);
    const body = h('div', { class: 'session-body' });
    fill(root, topBar(s.index / s.items.length), body);
    window.scrollTo(0, 0);

    // "Say the reference" before exercises about the verse's content (not before
    // address drills, where it would give the answer away).
    if (CONTENT_TYPES.has(type) && doc.settings.sayReference !== false && saidRefFor !== it.id) {
      return renderSayReference(body, verse, { quiet: s.quiet }, () => {
        saidRefFor = it.id;
        renderItem();
      });
    }

    const pool = buildPool(doc.verses, verse.id);
    const graded = it.role !== 'practice' && (it.type === 'recite' || it.hard); // word order standing in for recite
    const onResult = (res) => feedback(body, it, verse, type, graded, res);

    switch (type) {
      case 'read':
        return renderRead(body, verse, (res) => apply(res, type));
      case 'pick':
        return renderPick(body, verse, buildPick(verse, pool), onResult);
      case 'bank':
        return renderBank(body, verse, buildBank(verse, pool), onResult);
      case 'order': {
        const ex = buildOrder(verse, pool, Math.random, { distractors: orderDistractors(verse, it, s.quiet) });
        const label = graded ? (s.quiet && it.type === 'recite' ? 'Quiet mode · put the verse in order' : 'Put the verse in order') : 'Put the verse in order';
        return renderOrder(body, verse, ex, onResult, { label });
      }
      case 'recite':
        return renderRecite(body, {
          verse,
          context: it.role === 'ladder' ? 'learn' : it.role,
          onDone: (res) => apply(res, type),
          registerCleanup: (f) => cleanups.push(f),
        });
      case 'addrRef':
        return renderAddrRef(body, buildAddrRef(verse, doc.verses), onResult);
      case 'addrText':
        return renderAddrText(body, buildAddrText(verse, doc.verses), doc.verses, onResult);
      default:
        return apply({ score: 1, errors: 0 }, type);
    }
  };

  // ---------- feedback banner ----------
  const feedback = (body, it, verse, type, graded, res) => {
    const th = getDoc().settings.thresholds;
    let tone = 'good';
    let msg = praise();
    let detail = null;
    if (type === 'addrRef' || type === 'addrText') {
      if (res.correct && res.hinted) {
        tone = 'warn';
        msg = `Right — with a hint. It’s ${verse.reference}.`;
      } else if (!res.correct) {
        tone = 'bad';
        msg = type === 'addrRef' ? `It’s ${verse.reference}.` : `${verse.reference} is:`;
        detail = h('p', { class: 'detail scripture' }, type === 'addrRef' ? opening(verse.text, 12) : verse.text);
      }
    } else if (graded) {
      const pct = Math.round(res.score * 100);
      const learn = it.role === 'ladder';
      const grade = learn ? (res.score >= th.learnPass ? 'got' : 'missed') : gradeFromScore(res.score, th);
      if (grade === 'got') msg = learn ? `Learned — ${pct}%. It moves into review.` : `Well remembered — ${pct}%.`;
      else if (grade === 'shaky') {
        tone = 'warn';
        msg = `Almost — ${pct}%.`;
      } else {
        tone = 'bad';
        msg = learn ? `${pct}% — we’ll practice it again tomorrow.` : `${pct}% — let’s look at it again.`;
        detail = h('p', { class: 'detail scripture' }, verse.text);
      }
    } else if (res.errors) {
      const rate = res.items ? res.errors / res.items : 0;
      if (rate > 0.3 && it.role === 'ladder' && !it.repeat) {
        tone = 'warn';
        msg = 'Good effort — we’ll do this one once more.';
      } else {
        msg = `Done — ${slipsText(res.slips ?? res.errors, res.hints || 0)}.`;
      }
    }
    body.classList.add('has-banner');
    const banner = h(
      'div',
      { class: `banner ${tone === 'good' ? '' : tone}`, role: 'status' },
      h(
        'div',
        { class: 'banner-inner' },
        h('div', { class: 'msg' }, msg),
        detail,
        h('button', { class: 'btn btn-primary btn-big', onclick: () => { banner.remove(); apply(res, type); } }, 'Continue'),
      ),
    );
    root.append(banner);
    banner.querySelector('button').focus({ preventScroll: true });
  };

  // ---------- apply + advance ----------
  const apply = (res, type) => {
    const s = getSession();
    const base = practice ? { ...getDoc(), session: practice } : getDoc();
    const r = completeItem(base, s, { ...res, exercise: res.exercise || type }, { today: today() });
    if (practice) {
      practice = r.session;
      setDoc({ ...r.doc, session: getDoc().session });
    } else {
      setDoc(r.doc);
    }
    if (r.session.status === 'done') complete();
    else renderItem();
  };

  // ---------- complete ----------
  const complete = () => {
    runCleanups();
    const s = getSession();
    const results = s?.results || [];
    const accuracy = results.length ? results.filter((r) => r.good).length / results.length : 0;
    if (practice) {
      fill(root, 
        h(
          'div',
          { class: 'session-body complete' },
          h('h1', null, 'Practice done'),
          h('div', { class: 'summary' }, statBox('Items', results.length), statBox('Accuracy', `${Math.round(accuracy * 100)}%`)),
          h('div', { class: 'actions', style: { width: '100%' } }, h('button', { class: 'btn btn-primary btn-big', onclick: exit }, 'Done')),
        ),
      );
      return;
    }
    const { doc, summary } = finishSession(getDoc(), today());
    setDoc(doc);
    const more = summary.moreDue > 0;
    const nextBtn = more
      ? h('button', { class: 'btn btn-primary btn-big', onclick: () => startNew('daily') }, 'Keep going')
      : h('button', { class: 'btn btn-primary btn-big', onclick: () => startNew('extra') }, 'Extra practice');
    fill(root, 
      h(
        'div',
        { class: 'session-body complete' },
        h('h1', null, 'Session complete'),
        streakCelebration(summary.streakBefore, summary.streakAfter, summary.increased),
        summary.earnedFreeze ? h('p', { class: 'card notice ice' }, icon('snow'), 'You earned a streak freeze.') : null,
        h('div', { class: 'summary' }, statBox('Items done', summary.items), statBox('Accuracy', `${Math.round(summary.accuracy * 100)}%`)),
        h('p', { class: 'muted' }, more ? `${summary.moreDue} more due today.` : 'Everything due today is done.'),
        h('div', { class: 'actions', style: { width: '100%' } }, nextBtn, h('button', { class: 'btn btn-big btn-ghost', onclick: () => go('#/') }, 'Done for now')),
      ),
    );
  };

  const startNew = (kind) => {
    const doc = getDoc();
    const s = newSession(doc, today(), { kind, quiet: doc.session?.quiet ?? doc.settings.quietDefault });
    if (!s.items.length) return go('#/');
    setDoc({ ...doc, session: s });
    start();
  };

  const start = () => {
    const s = getSession();
    if (!s || !s.items?.length || (!practice && s.date !== t)) {
      fill(root, 
        topBar(0),
        h('div', { class: 'session-body' }, h('h2', null, 'Nothing to practice right now.'), h('div', { class: 'spacer' }), h('a', { class: 'btn btn-big', href: '#/' }, 'Home')),
      );
      return;
    }
    if (s.status === 'done') {
      if (s.streakCredited) return go('#/');
      return complete();
    }
    if (!practice && s.index === 0 && s.status === 'ready') return startScreen(s);
    renderItem();
  };

  start();
  return root;
}

function statBox(label, value) {
  return h('div', { class: 'stat' }, h('b', null, value), h('span', null, label));
}

