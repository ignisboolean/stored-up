import { h, icon, progressBar, prettyDate } from './dom.js';
import { tabScreen, go } from './nav.js';
import { getDoc, setDoc, update, today } from './state.js';
import { counts } from '../core/model.js';
import { addDays, daysBetween, weekday } from '../core/dates.js';
import { validSession, newSession, todayProgress, remainingDue } from '../core/session.js';
import { exportBackup } from './backup-ui.js';

export const BACKUP_REMINDER_DAYS = 14;

function streakHeader(doc) {
  const s = doc.streak;
  return h(
    'div',
    { class: 'streak-pill' },
    h(
      'div',
      { class: `streak ${s.current ? '' : 'cold'}`, 'aria-label': `${s.current} day streak` },
      icon('flame'),
      h('span', null, s.current),
    ),
    h(
      'div',
      { class: 'freezes', title: 'Streak freezes', 'aria-label': `${s.freezes} streak freeze${s.freezes === 1 ? '' : 's'}` },
      icon('snow'),
      h('span', null, s.freezes),
    ),
  );
}

function calendar(doc, t) {
  const weeks = 5;
  const start = addDays(t, -weekday(t) - 7 * (weeks - 1)); // Sunday, 4 weeks ago
  const practiced = new Set(doc.streak.practicedDays);
  const frozen = new Set(doc.streak.frozenDays);
  const grid = h('div', { class: 'calendar', 'aria-label': 'Practice calendar' });
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d) => grid.append(h('div', { class: 'dow' }, d)));
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    const cls = ['day'];
    if (practiced.has(d)) cls.push('done');
    else if (frozen.has(d)) cls.push('frozen');
    if (d === t) cls.push('today');
    if (d > t) cls.push('future');
    const label = `${prettyDate(d)}${practiced.has(d) ? ', practiced' : frozen.has(d) ? ', covered by a freeze' : ''}`;
    grid.append(h('div', { class: cls.join(' '), 'aria-label': label }, Number(d.slice(8))));
  }
  return grid;
}

function notices(doc, t) {
  const out = [];
  const n = doc.streak.notice;
  if (n && n.date === t) {
    const dismiss = () => {
      update((d) => ({ ...d, streak: { ...d.streak, notice: null } }));
      go('#/');
    };
    if (n.type === 'freezeUsed') {
      const days = n.days.map(prettyDate).join(', ');
      out.push(
        h(
          'div',
          { class: 'card notice ice' },
          icon('snow'),
          h('div', { class: 'grow' }, h('b', null, `A streak freeze covered ${days}.`), h('p', { class: 'small' }, 'Your streak is safe. Pick up where you left off today.')),
          h('button', { class: 'icon-btn', 'aria-label': 'Dismiss', onclick: dismiss }, icon('close')),
        ),
      );
    } else if (n.type === 'streakLost' && n.previous > 1) {
      out.push(
        h(
          'div',
          { class: 'card notice warn' },
          h('div', { class: 'grow' }, h('b', null, `Your ${n.previous}-day streak ended.`), h('p', { class: 'small' }, 'Today is a fresh start — His mercies are new every morning.')),
          h('button', { class: 'icon-btn', 'aria-label': 'Dismiss', onclick: dismiss }, icon('close')),
        ),
      );
    }
  }
  if (doc.verses.length) {
    const since = doc.settings.lastBackup || doc.createdAt;
    const days = since ? daysBetween(since, t) : 0;
    if (days >= BACKUP_REMINDER_DAYS) {
      out.push(
        h(
          'div',
          { class: 'card notice warn' },
          h(
            'div',
            { class: 'grow stack', style: { gap: '8px' } },
            h('b', null, doc.settings.lastBackup ? `Last backup was ${days} days ago.` : 'You haven’t backed up your verses yet.'),
            h('p', { class: 'small' }, 'Your verses live only on this phone. Save a copy to Files.'),
            h('div', null, h('button', { class: 'btn btn-small', onclick: async () => { await exportBackup(); go('#/'); } }, icon('share'), 'Back up now')),
          ),
        ),
      );
    }
  }
  return out;
}

/** Make sure today's queue exists so Home can show done / total. */
function ensureTodaySession(t) {
  let doc = getDoc();
  const s = validSession(doc, t);
  if (s && s.index > 0) return { mode: 'resume' };
  const due = remainingDue(doc, t);
  if (due > 0) {
    // (Re)build a not-yet-started session so it reflects any newly added verses.
    const kind = 'daily';
    const session = newSession(doc, t, { kind, quiet: s ? s.quiet : doc.settings.quietDefault });
    if (session.items.length) {
      setDoc({ ...doc, session });
      return { mode: doc.daily.sessionsDone > 0 ? 'more' : 'start' };
    }
  }
  if (s) setDoc({ ...doc, session: null });
  return { mode: doc.daily.sessionsDone > 0 ? 'done' : 'nothing' };
}

export function renderHome() {
  const t = today();
  const { mode } = getDoc().verses.length ? ensureTodaySession(t) : { mode: 'empty' };
  const doc = getDoc();
  const c = counts(doc.verses);
  const prog = todayProgress(doc, t);

  const head = h('div', { class: 'home-head' }, h('div', { class: 'brand' }, 'Stored Up'), streakHeader(doc));

  if (mode === 'empty') {
    return tabScreen(
      'home',
      head,
      ...notices(doc, t),
      h(
        'div',
        { class: 'empty' },
        h('p', { class: 'scripture small' }, '“I have stored up your word in my heart, that I might not sin against you.”'),
        h('p', { class: 'small' }, 'Psalm 119:11'),
        h('p', null, 'Add the verses you’re memorizing. Stored Up decides what to practice each day so older verses don’t slip away.'),
      ),
      h(
        'div',
        { class: 'actions' },
        h('a', { class: 'btn btn-primary btn-big', href: '#/add' }, 'Add your first verse'),
        h('a', { class: 'btn btn-big', href: '#/add/bulk' }, 'Add many at once'),
      ),
    );
  }

  const status = {
    start: ['Today’s practice', `${prog.total} item${prog.total === 1 ? '' : 's'} · about ${Math.max(2, Math.round(prog.total * 0.4))} min`],
    resume: ['Pick up where you left off', `${prog.total - prog.done} item${prog.total - prog.done === 1 ? '' : 's'} left`],
    more: ['More is due today', 'Keep going while it’s fresh.'],
    done: ['All done for today', 'Nicely done. Come back tomorrow, or practice a little extra.'],
    nothing: ['Nothing due right now', 'Your next reviews come up soon. Extra practice is always welcome.'],
  }[mode];

  const button = {
    start: ['Start', () => go('#/session')],
    resume: ['Continue', () => go('#/session')],
    more: ['Keep going', () => go('#/session')],
    done: ['Extra practice', () => startExtra(t)],
    nothing: ['Extra practice', () => startExtra(t)],
  }[mode];

  const reviewing = doc.verses.some((v) => v.stage === 'review');
  const pct = prog.total ? prog.done / prog.total : mode === 'done' ? 1 : 0;

  return tabScreen(
    'home',
    head,
    ...notices(doc, t),
    h(
      'section',
      { class: 'card today-card' },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', null, status[0]), h('p', { class: 'muted small' }, status[1]))),
      h('div', { class: 'row', style: { alignItems: 'baseline' } }, h('span', { class: 'big' }, prog.done), h('span', { class: 'muted' }, `/ ${prog.total} done today`)),
      progressBar(pct, mode === 'done' ? 'good' : ''),
    ),
    h(
      'section',
      { class: 'stats', 'aria-label': 'Verses' },
      h('div', { class: 'stat' }, h('b', null, c.learning), h('span', null, 'Learning')),
      h('div', { class: 'stat' }, h('b', null, c.reviewing), h('span', null, 'Reviewing')),
      h('div', { class: 'stat' }, h('b', null, c.mastered), h('span', null, 'Mastered')),
    ),
    h('section', { class: 'stack', style: { gap: '8px' } }, h('h3', { class: 'muted small' }, 'Recent weeks'), calendar(doc, t)),
    h(
      'div',
      { class: 'actions' },
      (mode === 'done' || mode === 'nothing') && !reviewing
        ? h('a', { class: 'btn btn-primary btn-big', href: '#/add' }, 'Add another verse')
        : h('button', { class: 'btn btn-primary btn-big', onclick: button[1] }, button[0]),
    ),
  );
}

function startExtra(t) {
  const doc = getDoc();
  const session = newSession(doc, t, { kind: 'extra', quiet: doc.settings.quietDefault });
  if (!session.items.length) {
    go('#/library');
    return;
  }
  setDoc({ ...doc, session });
  go('#/session');
}
