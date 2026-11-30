import { h, icon, confirmDialog, toast, prettyDate , fill } from './dom.js';
import { go } from './nav.js';
import { getDoc, update, updateVerse, today } from './state.js';
import { statusText, verseKey, LADDER } from '../core/model.js';
import { parseReference, formatReference } from '../core/reference.js';
import { cleanPastedText, pickKeyWords } from '../core/text.js';
import { keywordEditor } from './keywords.js';
import { GRADE_LABELS } from '../core/matcher.js';

const EXERCISE_LABELS = {
  read: 'Read',
  pick: 'Pick a word',
  bank: 'Word bank',
  order: 'Word order',
  recite: 'Recite',
  addrRef: 'Which reference?',
  addrText: 'Which verse?',
};

function gradeChip(grade) {
  if (!grade) return null;
  const cls = grade === 'got' ? 'good' : grade === 'shaky' ? 'warn' : 'bad';
  return h('span', { class: `chip ${cls}` }, GRADE_LABELS[grade]);
}

function stats(v, t) {
  const item = (k, val) => h('div', null, h('span', { class: 'k' }, k), h('span', { class: 'v' }, val));
  const learning = v.stage === 'learning';
  return h(
    'div',
    { class: 'kv' },
    item('Status', statusText(v, t)),
    learning ? item('Next step', LADDER[v.learningStep] ? EXERCISE_LABELS[LADDER[v.learningStep]] : '—') : item('Interval', `${v.intervalDays} day${v.intervalDays === 1 ? '' : 's'}`),
    item('Reviews', v.reps),
    item('Lapses', v.lapses),
    item('Address', v.addressStats.seen ? `${v.addressStats.seen - v.addressStats.missed}/${v.addressStats.seen} right` : '—'),
    item('Ease', v.ease.toFixed(2)),
    item('Added', prettyDate(v.createdAt)),
    item('Due', v.stage === 'review' ? prettyDate(v.dueDate) : '—'),
  );
}

function editForm(v, onDone) {
  const refIn = h('input', { type: 'text', value: v.reference, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', spellcheck: 'false' });
  const refMsg = h('div', { class: 'field-ok' });
  const trIn = h('input', { type: 'text', value: v.translation, autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' });
  const textIn = h('textarea', { rows: 6 });
  textIn.value = v.text;
  const check = () => {
    const r = parseReference(refIn.value);
    refMsg.className = r.ok ? 'field-ok' : 'field-error';
    refMsg.textContent = r.ok ? r.display : r.error;
    return r;
  };
  refIn.addEventListener('input', check);
  check();
  return h(
    'section',
    { class: 'card stack' },
    h('h2', null, 'Edit verse'),
    h('label', { class: 'field' }, 'Reference', refIn, refMsg),
    h('label', { class: 'field' }, 'Translation', trIn),
    h('label', { class: 'field' }, 'Text', textIn),
    h(
      'div',
      { class: 'actions-row' },
      h('button', { class: 'btn', onclick: () => onDone(false) }, 'Cancel'),
      h(
        'button',
        {
          class: 'btn btn-primary',
          onclick: () => {
            const r = check();
            if (!r.ok) return;
            const text = cleanPastedText(textIn.value, r.ref);
            if (!text) {
              toast('The verse text is empty.');
              return;
            }
            const translation = (trIn.value.trim() || v.translation).toUpperCase();
            const next = { ...v, ref: r.ref, reference: formatReference(r.ref), translation, text };
            const dupe = getDoc().verses.some((o) => o.id !== v.id && verseKey(o) === verseKey(next));
            if (dupe) {
              toast(`${next.reference} (${translation}) is already in your library.`);
              return;
            }
            if (text !== v.text) next.keyWordIndices = pickKeyWords(text);
            updateVerse(v.id, () => next);
            onDone(true);
          },
        },
        'Save',
      ),
    ),
  );
}

export function renderVerse(id) {
  const t = today();
  const v = getDoc().verses.find((x) => x.id === id);
  if (!v) {
    return h('main', { class: 'screen' }, h('p', null, 'That verse isn’t in your library.'), h('a', { class: 'btn', href: '#/library' }, 'Back to Library'));
  }
  const screen = h('main', { class: 'screen' });
  const rerender = () => screen.replaceWith(renderVerse(id));

  let editing = false;
  const body = h('div', { class: 'stack-lg' });

  const draw = () => {
    const cur = getDoc().verses.find((x) => x.id === id);
    fill(body, );
    if (editing) {
      body.append(
        editForm(cur, (saved) => {
          editing = false;
          if (saved) toast('Saved.');
          rerender();
        }),
      );
      return;
    }
    const history = cur.history.slice(-25).reverse();
    body.append(
      h(
        'section',
        { class: 'card stack' },
        h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, cur.reference), h('span', { class: 'chip' }, cur.translation)),
        h('p', { class: 'scripture' }, cur.text),
      ),
      h('section', { class: 'card' }, stats(cur, t)),
      h(
        'section',
        { class: 'stack' },
        h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Key words'), h('button', {
          class: 'btn btn-ghost btn-small',
          onclick: () => {
            updateVerse(id, (x) => ({ ...x, keyWordIndices: pickKeyWords(x.text) }));
            draw();
          },
        }, 'Reset')),
        h('p', { class: 'muted small' }, 'Tap words to choose which ones get blanked in the word exercises.'),
        keywordEditor(cur.text, cur.keyWordIndices, (indices) => {
          if (indices.length < 2) toast('Pick at least 2 key words for the word exercises.');
          updateVerse(id, (x) => ({ ...x, keyWordIndices: indices }));
        }),
      ),
      h(
        'section',
        { class: 'stack' },
        h('h3', null, 'History'),
        history.length
          ? h(
              'div',
              { class: 'history' },
              history.map((e) =>
                h(
                  'div',
                  { class: 'h' },
                  h('span', { class: 'muted', style: { minWidth: '62px' } }, prettyDate(e.date)),
                  h('span', { class: 'grow' }, EXERCISE_LABELS[e.exercise] || e.exercise, e.repeat ? h('span', { class: 'muted small' }, ' · again') : null),
                  e.score !== null && e.score !== undefined ? h('span', { class: 'muted small' }, `${Math.round(e.score * 100)}%`) : null,
                  gradeChip(e.grade),
                ),
              ),
            )
          : h('p', { class: 'muted' }, 'No practice yet.'),
      ),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn btn-primary btn-big', onclick: () => go(`#/practice/${encodeURIComponent(id)}`) }, 'Practice now'),
        h('div', { class: 'actions-row' },
          h('button', { class: 'btn', onclick: () => { editing = true; draw(); window.scrollTo(0, 0); } }, 'Edit'),
          h(
            'button',
            {
              class: 'btn btn-danger',
              onclick: async () => {
                const ok = await confirmDialog({
                  title: `Delete ${cur.reference}?`,
                  message: 'Its history and schedule will be removed. This can’t be undone.',
                  confirmLabel: 'Delete verse',
                  danger: true,
                });
                if (!ok) return;
                update((d) => ({ ...d, verses: d.verses.filter((x) => x.id !== id) }));
                toast(`Deleted ${cur.reference}.`);
                go('#/library');
              },
            },
            'Delete',
          ),
        ),
      ),
    );
  };
  draw();

  screen.append(
    h('div', { class: 'topbar' }, h('a', { class: 'icon-btn', href: '#/library', 'aria-label': 'Back to Library' }, icon('back')), h('h2', null, v.reference)),
    body,
  );
  return screen;
}
