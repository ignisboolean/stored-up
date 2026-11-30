import { h, toast, toggleRow, segmented , fill } from './dom.js';
import { tabScreen, go } from './nav.js';
import { getDoc, update, updateSettings, today } from './state.js';
import { parseReference } from '../core/reference.js';
import { cleanPastedText, pickKeyWords } from '../core/text.js';
import { createVerse, verseKey } from '../core/model.js';
import { parseBulk, spreadOffsets } from '../core/bulk.js';
import { keywordEditor } from './keywords.js';

const inputAttrs = { autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' };

function currentTranslation() {
  const s = getDoc().settings;
  return s.lastTranslation || s.defaultTranslation || 'ESV';
}

function singleForm() {
  const state = { ref: null, text: '', keys: [], known: false, keysTouched: false };
  const refIn = h('input', { type: 'text', placeholder: 'Eph 2:10', autocapitalize: 'words', enterkeyhint: 'next', ...inputAttrs });
  const refMsg = h('div', { class: 'muted small' }, 'Book chapter:verse — e.g. Eph 2:10, 1 Cor 13:4-7');
  const trIn = h('input', { type: 'text', value: currentTranslation(), autocapitalize: 'characters', ...inputAttrs, style: { maxWidth: '140px' } });
  const textIn = h('textarea', { rows: 5, placeholder: 'Paste the verse text', autocapitalize: 'sentences' });
  const preview = h('div', { class: 'stack hidden' });
  const saveBtn = h('button', { class: 'btn btn-primary btn-big', disabled: true }, 'Save verse');

  const refresh = () => {
    const r = parseReference(refIn.value);
    if (!refIn.value.trim()) {
      state.ref = null;
      refMsg.className = 'muted small';
      refMsg.textContent = 'Book chapter:verse — e.g. Eph 2:10, 1 Cor 13:4-7';
    } else if (r.ok) {
      state.ref = r.ref;
      refMsg.className = 'field-ok';
      refMsg.textContent = `✓ ${r.display}`;
      if (r.translation && trIn.value.trim().toUpperCase() !== r.translation) trIn.value = r.translation;
    } else {
      state.ref = null;
      refMsg.className = 'field-error';
      refMsg.textContent = r.error;
    }
    const cleaned = cleanPastedText(textIn.value, state.ref);
    if (cleaned !== state.text) {
      state.text = cleaned;
      if (!state.keysTouched) state.keys = pickKeyWords(cleaned);
      drawPreview();
    }
    saveBtn.disabled = !(state.ref && state.text);
  };

  const drawPreview = () => {
    preview.classList.toggle('hidden', !state.text);
    if (!state.text) return;
    fill(preview, 
      h('div', { class: 'stack', style: { gap: '4px' } }, h('h3', null, 'Cleaned text'), h('p', { class: 'muted small' }, 'Footnote markers, verse numbers and extra spaces removed.')),
      h('div', { class: 'card soft' }, h('p', { class: 'scripture small' }, state.text)),
      h('div', { class: 'stack', style: { gap: '4px' } }, h('h3', null, 'Key words'), h('p', { class: 'muted small' }, 'Tap to toggle. Key words get blanked in the word exercises.')),
      keywordEditor(state.text, state.keys, (k) => {
        state.keys = k;
        state.keysTouched = true;
      }),
    );
  };

  refIn.addEventListener('input', refresh);
  textIn.addEventListener('input', () => {
    state.keysTouched = false;
    refresh();
  });

  saveBtn.addEventListener('click', () => {
    refresh();
    if (!state.ref || !state.text) return;
    const t = today();
    const translation = (trIn.value.trim() || 'ESV').toUpperCase();
    const verse = createVerse({ ref: state.ref, translation, text: state.text, keyWordIndices: state.keys.length >= 2 ? state.keys : undefined, known: state.known, today: t, dueOffset: 0 });
    if (getDoc().verses.some((v) => verseKey(v) === verseKey(verse))) {
      toast(`${verse.reference} (${translation}) is already in your library.`);
      return;
    }
    update((d) => ({ ...d, verses: [...d.verses, verse] }));
    updateSettings({ lastTranslation: translation });
    toast(`Added ${verse.reference}.`);
    refIn.value = '';
    textIn.value = '';
    state.keysTouched = false;
    refresh();
    refIn.focus();
  });

  return h(
    'div',
    { class: 'stack-lg' },
    h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      h('label', { class: 'field grow' }, 'Reference', refIn, refMsg),
      h('label', { class: 'field' }, 'Translation', trIn),
    ),
    h('label', { class: 'field' }, 'Verse text', textIn),
    preview,
    h('div', { class: 'card soft' }, toggleRow('I already know this verse', false, (v) => (state.known = v), 'Skip the learning steps and go straight to review.')),
    h('div', { class: 'actions' }, saveBtn),
  );
}

function bulkForm() {
  let parsed = { entries: [], errors: [] };
  let known = true;
  const ta = h('textarea', {
    rows: 10,
    placeholder: 'Eph 2:10 ESV — For we are his workmanship…\nRom 8:28 — And we know that…\nPs 119:11 | I have stored up your word…',
    autocapitalize: 'sentences',
    spellcheck: 'false',
  });
  const out = h('div', { class: 'stack' });
  const addBtn = h('button', { class: 'btn btn-primary btn-big', disabled: true }, 'Add verses');

  const existing = () => new Set(getDoc().verses.map(verseKey));

  const draw = () => {
    parsed = parseBulk(ta.value, currentTranslation());
    const have = existing();
    const fresh = parsed.entries.filter((e) => !have.has(verseKey(e)));
    const dupes = parsed.entries.length - fresh.length;
    addBtn.disabled = !fresh.length;
    addBtn.textContent = fresh.length ? `Add ${fresh.length} verse${fresh.length === 1 ? '' : 's'}` : 'Add verses';
    fill(out, );
    if (!ta.value.trim()) return;
    out.append(
      h('p', { class: 'muted small' }, `${parsed.entries.length} found${dupes ? ` · ${dupes} already in your library` : ''}${parsed.errors.length ? ` · ${parsed.errors.length} need fixing` : ''}`),
    );
    for (const e of parsed.errors) {
      out.append(h('div', { class: 'card notice warn' }, h('div', null, h('b', null, `Line ${e.line}: `), e.error, h('div', { class: 'muted small' }, e.input))));
    }
    for (const e of parsed.entries) {
      const dupe = have.has(verseKey(e));
      out.append(
        h(
          'div',
          { class: 'card soft stack', style: { gap: '4px', opacity: dupe ? 0.5 : 1 } },
          h('div', { class: 'row' }, h('b', { class: 'grow' }, e.reference), h('span', { class: 'chip' }, e.translation), dupe ? h('span', { class: 'chip warn' }, 'Already added') : null),
          h('p', { class: 'scripture small' }, e.text),
        ),
      );
    }
  };

  let timer;
  ta.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 250);
  });

  addBtn.addEventListener('click', () => {
    draw();
    const t = today();
    const have = existing();
    const fresh = parsed.entries.filter((e) => !have.has(verseKey(e)));
    if (!fresh.length) return;
    const offsets = known ? spreadOffsets(fresh.length) : [];
    const verses = fresh.map((e, i) =>
      createVerse({ ref: e.ref, translation: e.translation, text: e.text, known, today: t, dueOffset: known ? offsets[i] : 0, id: undefined }),
    );
    update((d) => ({ ...d, verses: [...d.verses, ...verses] }));
    updateSettings({ lastTranslation: fresh[fresh.length - 1].translation });
    toast(`Added ${verses.length} verse${verses.length === 1 ? '' : 's'}.`);
    ta.value = '';
    draw();
    go('#/library');
  });

  return h(
    'div',
    { class: 'stack-lg' },
    h('p', { class: 'muted' }, 'One verse per line: reference, optional translation, then — - | or : and the text.'),
    ta,
    h('div', { class: 'card soft' }, toggleRow('I already know these verses', known, (v) => (known = v), 'They go straight into review, with first reviews spread over the next 7–10 days.')),
    out,
    h('div', { class: 'actions' }, addBtn),
  );
}

export function renderAdd(mode = 'single') {
  const body = mode === 'bulk' ? bulkForm() : singleForm();
  return tabScreen(
    'plus',
    h('div', { class: 'topbar' }, h('h1', null, 'Add')),
    segmented(
      [
        ['single', 'One verse'],
        ['bulk', 'Many at once'],
      ],
      mode,
      (v) => go(v === 'bulk' ? '#/add/bulk' : '#/add'),
    ),
    body,
  );
}
