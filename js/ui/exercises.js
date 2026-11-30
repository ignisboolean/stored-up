// Renderers for the non-voice exercises. Each calls done(result) once:
// result = { score, errors, items, slips, hints, correct?, hinted?, answer? }
// errors = slips + hints × HINT_COST (hints cost half a slip).

import { h, icon, shake, fill } from './dom.js';
import { splitCore } from '../core/text.js';
import { matchesAnswer, orderTileFits, accuracy, firstLetterHint, optionsToRemove, HINT_COST } from '../core/exercises.js';

function refHeader(verse, label) {
  return [
    h('div', { class: 'ex-label' }, label),
    h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, verse.reference), h('span', { class: 'chip' }, verse.translation)),
  ];
}

/** A small "Hint" button. onHint() returns false when there's nothing more to show. */
function hintButton(onHint, label = 'Hint') {
  const b = h('button', { type: 'button', class: 'btn btn-small hint-btn' }, icon('bulb'), label);
  b.addEventListener('click', () => {
    if (onHint() === false) b.disabled = true;
  });
  return b;
}

const hintRow = (...buttons) => h('div', { class: 'hint-row' }, ...buttons);

/**
 * Verse text where some word indices are blanks.
 * state: Map(index -> 'empty'|'current'|'filled'); letters: Map(index -> "w…")
 */
function verseWithBlanks(words, state, letters = new Map()) {
  const p = h('p', { class: 'scripture' });
  words.forEach((w, i) => {
    if (i) p.append(' ');
    const st = state.get(i);
    if (!st) {
      p.append(w);
      return;
    }
    const { pre, core, post } = splitCore(w);
    if (st === 'filled') {
      p.append(pre, h('span', { class: 'filled' }, core), post);
    } else {
      const width = `${Math.max(3, Math.round(core.length * 0.9))}ch`;
      const letter = letters.get(i);
      p.append(
        pre,
        h(
          'span',
          { class: `blank ${st === 'current' ? 'current' : ''}`, style: { minWidth: width }, 'aria-label': letter ? `blank starting with ${letter[0]}` : 'blank' },
          letter ? h('span', { class: 'hint-letter' }, letter) : ' ',
        ),
        post,
      );
    }
  });
  return p;
}

/**
 * "Say the reference" — shown before exercises about a verse's content so the
 * address gets said every time. No mic, no grading.
 */
export function renderSayReference(container, verse, { quiet = false } = {}, onContinue) {
  fill(
    container,
    h('div', { class: 'ex-label' }, quiet ? 'Read the reference' : 'Say the reference'),
    h(
      'div',
      { class: 'say-ref' },
      h('div', { class: 'say-ref-big' }, verse.reference),
      h('span', { class: 'chip' }, verse.translation),
    ),
    h('p', { class: 'muted center' }, quiet ? 'Read it to yourself before you start.' : 'Say it out loud before you start.'),
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary btn-big', onclick: onContinue }, quiet ? 'Continue' : 'I said it')),
  );
}

export function renderRead(container, verse, done) {
  fill(
    container,
    ...refHeader(verse, 'Read'),
    h('p', { class: 'muted' }, 'Read it aloud slowly, with the reference.'),
    h('p', { class: 'scripture' }, verse.text),
    h('p', { class: 'muted small' }, verse.reference),
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary btn-big', onclick: () => done({ score: 1, errors: 0, items: 1, silent: true }) }, 'I read it')),
  );
}

export function renderPick(container, verse, ex, done) {
  let k = 0;
  let slips = 0;
  let hints = 0;
  let level = 0; // hints used on the current blank
  const state = new Map(ex.blanks.map((b, i) => [b.index, i === 0 ? 'current' : 'empty']));
  const letters = new Map();
  const textWrap = h('div');
  const opts = h('div', { class: 'options' });
  const result = () => ({ score: accuracy(slips + hints * HINT_COST, ex.blanks.length), errors: slips + hints * HINT_COST, items: ex.blanks.length, slips, hints });

  const hint = hintButton(() => {
    const b = ex.blanks[k];
    if (!b) return false;
    hints++;
    level++;
    if (level === 1) {
      letters.set(b.index, firstLetterHint(b.answer));
      drawText();
    } else {
      const shown = [...opts.querySelectorAll('.tile:not(.eliminated):not([disabled])')].map((t) => t.textContent);
      const gone = new Set(optionsToRemove(shown, (o) => matchesAnswer(b.answer, o)));
      opts.querySelectorAll('.tile').forEach((t) => gone.has(t.textContent) && t.classList.add('eliminated'));
      return false; // nothing more for this blank
    }
    return true;
  });

  const drawText = () => fill(textWrap, verseWithBlanks(ex.words, state, letters));
  const draw = () => {
    drawText();
    fill(opts);
    level = 0;
    hint.disabled = false;
    const b = ex.blanks[k];
    if (!b) return;
    for (const o of b.options) {
      const btn = h('button', { class: 'tile', type: 'button' }, o);
      btn.addEventListener('click', () => {
        if (matchesAnswer(b.answer, o)) {
          state.set(b.index, 'filled');
          k++;
          if (k < ex.blanks.length) {
            state.set(ex.blanks[k].index, 'current');
            draw();
          } else {
            draw();
            hint.disabled = true;
            done(result());
          }
        } else {
          slips++;
          btn.classList.add('wrong');
          shake(btn);
          btn.disabled = true;
        }
      });
      opts.append(btn);
    }
  };
  draw();
  fill(container, ...refHeader(verse, 'Pick the missing word'), textWrap, h('div', { class: 'spacer' }), hintRow(hint), opts);
}

export function renderBank(container, verse, ex, done) {
  let k = 0;
  let slips = 0;
  let hints = 0;
  let level = 0;
  const state = new Map(ex.blanks.map((b, i) => [b.index, i === 0 ? 'current' : 'empty']));
  const letters = new Map();
  const textWrap = h('div');
  const tiles = h('div', { class: 'tiles' });
  const drawText = () => fill(textWrap, verseWithBlanks(ex.words, state, letters));

  const hint = hintButton(() => {
    const b = ex.blanks[k];
    if (!b) return false;
    hints++;
    level++;
    if (level === 1) {
      letters.set(b.index, firstLetterHint(b.answer));
      drawText();
      return true;
    }
    const target = [...tiles.querySelectorAll('.tile:not(.used)')].find((t) => matchesAnswer(b.answer, t.textContent));
    target?.classList.add('hinted');
    return false;
  });

  for (const t of ex.tiles) {
    const btn = h('button', { class: 'tile', type: 'button' }, t.text);
    btn.addEventListener('click', () => {
      const b = ex.blanks[k];
      if (!b) return;
      if (matchesAnswer(b.answer, t.text)) {
        btn.classList.add('used');
        btn.disabled = true;
        tiles.querySelectorAll('.hinted').forEach((x) => x.classList.remove('hinted'));
        state.set(b.index, 'filled');
        k++;
        level = 0;
        hint.disabled = false;
        if (ex.blanks[k]) state.set(ex.blanks[k].index, 'current');
        drawText();
        if (k >= ex.blanks.length) {
          hint.disabled = true;
          const errors = slips + hints * HINT_COST;
          done({ score: accuracy(errors, ex.blanks.length), errors, items: ex.blanks.length, slips, hints });
        }
      } else {
        slips++;
        shake(btn);
      }
    });
    tiles.append(btn);
  }
  drawText();
  fill(container, ...refHeader(verse, 'Fill in the key words'), textWrap, h('div', { class: 'spacer' }), hintRow(hint), tiles);
}

export function renderOrder(container, verse, ex, done, { label = 'Put the verse in order' } = {}) {
  let pos = 0;
  let slips = 0;
  let hints = 0;
  const built = h('div', { class: 'built', 'aria-live': 'polite' });
  const cursor = h('span', { class: 'cursor' });
  built.append(cursor);
  const tiles = h('div', { class: 'tiles' });
  const buttons = [];

  const hint = hintButton(() => {
    if (pos >= ex.units.length) return false;
    const next = buttons.find(({ t, btn }) => !btn.disabled && orderTileFits(ex, pos, t));
    if (!next || next.btn.classList.contains('hinted')) return true;
    hints++;
    next.btn.classList.add('hinted');
    return true;
  });

  for (const t of ex.tiles) {
    const btn = h('button', { class: 'tile', type: 'button' }, t.label);
    buttons.push({ t, btn });
    btn.addEventListener('click', () => {
      if (orderTileFits(ex, pos, t)) {
        const u = ex.units[pos];
        const text = ex.words.slice(u.start, u.end).join(' ');
        cursor.before(h('span', { class: 'placed' }, (pos ? ' ' : '') + text));
        btn.classList.add('used');
        btn.disabled = true;
        tiles.querySelectorAll('.hinted').forEach((x) => x.classList.remove('hinted'));
        pos++;
        if (pos >= ex.units.length) {
          cursor.remove();
          hint.disabled = true;
          const errors = slips + hints * HINT_COST;
          done({ score: accuracy(errors, ex.units.length), errors, items: ex.units.length, slips, hints });
        }
      } else {
        slips++;
        shake(btn);
      }
    });
    tiles.append(btn);
  }
  fill(
    container,
    ...refHeader(verse, label),
    ex.distractors ? h('p', { class: 'muted small' }, `Careful — ${ex.distractors} tile${ex.distractors === 1 ? ' doesn’t' : 's don’t'} belong.`) : null,
    built,
    h('div', { class: 'spacer' }),
    hintRow(hint),
    tiles,
  );
}

/** Shared single-answer multiple choice for the address drills, with a 50/50 hint. */
function choice(opts, items, isAnswer, done, extra) {
  let answered = false;
  let hinted = false;
  const hint = hintButton(() => {
    if (answered) return false;
    hinted = true;
    const shown = items.filter((x) => !x.btn.classList.contains('eliminated'));
    const gone = new Set(optionsToRemove(shown, (x) => isAnswer(x.value)));
    gone.forEach((x) => x.btn.classList.add('eliminated'));
    return false;
  }, 'Hint: remove two');
  for (const it of items) {
    it.btn.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      hint.disabled = true;
      const correct = isAnswer(it.value);
      it.btn.classList.add(correct ? 'right' : 'wrong');
      if (!correct) {
        shake(it.btn);
        items.find((x) => isAnswer(x.value))?.btn.classList.add('right');
      }
      done({ correct, hinted, score: correct ? (hinted ? 0.5 : 1) : 0, errors: correct ? 0 : 1, items: 1, ...extra(it.value) });
    });
    opts.append(it.btn);
  }
  return hint;
}

export function renderAddrRef(container, ex, done) {
  const opts = h('div', { class: 'options list sans' });
  const items = ex.options.map((o) => ({ value: o, btn: h('button', { class: 'tile', type: 'button' }, o) }));
  const hint = choice(opts, items, (v) => v === ex.answer, done, () => ({ answer: ex.answer }));
  fill(container, h('div', { class: 'ex-label' }, 'Which reference?'), h('p', { class: 'scripture' }, ex.text), h('div', { class: 'spacer' }), hintRow(hint), opts);
}

export function renderAddrText(container, ex, verses, done) {
  const opts = h('div', { class: 'options list' });
  const answer = ex.options.find((o) => o.id === ex.answerId);
  const items = ex.options.map((o) => ({ value: o.id, btn: h('button', { class: 'tile', type: 'button' }, o.text) }));
  const hint = choice(opts, items, (v) => v === ex.answerId, done, (picked) => ({
    answer: answer.text,
    picked: verses.find((v) => v.id === picked)?.reference,
  }));
  fill(
    container,
    h('div', { class: 'ex-label' }, 'Which verse is it?'),
    h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, ex.reference)),
    h('div', { class: 'spacer' }),
    hintRow(hint),
    opts,
  );
}
