import { h, icon , fill } from './dom.js';
import { tabScreen } from './nav.js';
import { getDoc, today } from './state.js';
import { statusText, strength } from '../core/model.js';
import { opening, normalizeWord } from '../core/text.js';
import { compareRefs } from '../core/reference.js';

let lastQuery = '';

function strengthEl(v) {
  const n = Math.max(v.stage === 'learning' ? 0 : 1, Math.round(strength(v) * 5));
  const bars = [];
  for (let i = 0; i < 5; i++) bars.push(h('i', { class: i < n ? 'on' : '' }));
  return h('div', { class: `strength ${v.stage === 'learning' ? 'learning' : ''}`, 'aria-label': `Strength ${n} of 5` }, bars);
}

export function verseRow(v, t) {
  return h(
    'a',
    { class: 'verse-row', href: `#/verse/${encodeURIComponent(v.id)}`, style: { color: 'inherit', textDecoration: 'none' } },
    h(
      'div',
      { class: 'main' },
      h('div', { class: 'ref' }, v.reference, h('span', { class: 'tr' }, v.translation)),
      h('div', { class: 'snip' }, opening(v.text, 7)),
      h('div', { class: 'status' }, statusText(v, t)),
    ),
    strengthEl(v),
  );
}

export function renderLibrary() {
  const doc = getDoc();
  const t = today();
  const verses = doc.verses.slice().sort((a, b) => compareRefs(a.ref, b.ref) || a.translation.localeCompare(b.translation));
  const list = h('div', { class: 'verse-list' });
  const count = h('p', { class: 'muted small' });

  const render = (q) => {
    // Each query word must appear either literally ("2:10") or ignoring punctuation ("lords").
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = verses.filter((v) => {
      if (!words.length) return true;
      const raw = `${v.reference} ${v.translation} ${v.text}`.toLowerCase();
      const norm = raw.split(/\s+/).map(normalizeWord).join(' ');
      return words.every((w) => raw.includes(w) || (normalizeWord(w) && norm.includes(normalizeWord(w))));
    });
    fill(list, ...shown.map((v) => verseRow(v, t)));
    count.textContent = words.length ? `${shown.length} of ${verses.length} verses` : `${verses.length} verse${verses.length === 1 ? '' : 's'}`;
    if (!shown.length && verses.length) list.append(h('p', { class: 'empty' }, 'No verses match.'));
  };

  const search = h('input', {
    type: 'search',
    placeholder: 'Search reference or words',
    'aria-label': 'Search verses',
    value: lastQuery,
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
    oninput: (e) => {
      lastQuery = e.target.value;
      render(lastQuery);
    },
  });

  if (!verses.length) {
    return tabScreen(
      'book',
      h('div', { class: 'topbar' }, h('h1', null, 'Library')),
      h('div', { class: 'empty' }, h('p', null, 'Your library is empty.'), h('a', { class: 'btn btn-primary', href: '#/add' }, 'Add a verse')),
    );
  }

  render(lastQuery);
  return tabScreen(
    'book',
    h('div', { class: 'topbar' }, h('h1', null, 'Library'), h('a', { class: 'btn btn-small', href: '#/add', 'aria-label': 'Add verse' }, icon('plus'), 'Add')),
    search,
    count,
    list,
  );
}
