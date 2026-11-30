// Renderers for the non-voice exercises. Each calls done(result) once:
// result = { score, errors, items, correct?, answer? }

import { h, shake , fill } from './dom.js';
import { splitCore } from '../core/text.js';
import { matchesAnswer, orderTileFits, accuracy } from '../core/exercises.js';

function refHeader(verse, label) {
  return [
    h('div', { class: 'ex-label' }, label),
    h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, verse.reference), h('span', { class: 'chip' }, verse.translation)),
  ];
}

/** Verse text where some word indices are blanks. state: Map(index -> 'empty'|'current'|'filled') */
function verseWithBlanks(words, blanks, state) {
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
      p.append(pre, h('span', { class: `blank ${st === 'current' ? 'current' : ''}`, style: { minWidth: width }, 'aria-label': 'blank' }, ' '), post);
    }
  });
  return p;
}

export function renderRead(container, verse, done) {
  fill(container, 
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
  let errors = 0;
  const state = new Map(ex.blanks.map((b, i) => [b.index, i === 0 ? 'current' : 'empty']));
  const textWrap = h('div');
  const opts = h('div', { class: 'options' });

  const draw = () => {
    fill(textWrap, verseWithBlanks(ex.words, ex.blanks, state));
    fill(opts, );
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
            done({ score: accuracy(errors, ex.blanks.length), errors, items: ex.blanks.length });
          }
        } else {
          errors++;
          btn.classList.add('wrong');
          shake(btn);
          btn.disabled = true;
        }
      });
      opts.append(btn);
    }
  };
  draw();
  fill(container, ...refHeader(verse, 'Pick the missing word'), textWrap, h('div', { class: 'spacer' }), opts);
}

export function renderBank(container, verse, ex, done) {
  let k = 0;
  let errors = 0;
  const state = new Map(ex.blanks.map((b, i) => [b.index, i === 0 ? 'current' : 'empty']));
  const textWrap = h('div');
  const tiles = h('div', { class: 'tiles' });
  const drawText = () => fill(textWrap, verseWithBlanks(ex.words, ex.blanks, state));

  for (const t of ex.tiles) {
    const btn = h('button', { class: 'tile', type: 'button' }, t.text);
    btn.addEventListener('click', () => {
      const b = ex.blanks[k];
      if (!b) return;
      if (matchesAnswer(b.answer, t.text)) {
        btn.classList.add('used');
        btn.disabled = true;
        state.set(b.index, 'filled');
        k++;
        if (ex.blanks[k]) state.set(ex.blanks[k].index, 'current');
        drawText();
        if (k >= ex.blanks.length) done({ score: accuracy(errors, ex.blanks.length), errors, items: ex.blanks.length });
      } else {
        errors++;
        shake(btn);
      }
    });
    tiles.append(btn);
  }
  drawText();
  fill(container, ...refHeader(verse, 'Fill in the key words'), textWrap, h('div', { class: 'spacer' }), tiles);
}

export function renderOrder(container, verse, ex, done, { label = 'Put the verse in order' } = {}) {
  let pos = 0;
  let errors = 0;
  const built = h('div', { class: 'built', 'aria-live': 'polite' });
  const cursor = h('span', { class: 'cursor' });
  built.append(cursor);
  const tiles = h('div', { class: 'tiles' });

  for (const t of ex.tiles) {
    const btn = h('button', { class: 'tile', type: 'button' }, t.label);
    btn.addEventListener('click', () => {
      if (orderTileFits(ex, pos, t)) {
        const u = ex.units[pos];
        const text = ex.words.slice(u.start, u.end).join(' ');
        cursor.before(h('span', { class: 'placed' }, (pos ? ' ' : '') + text));
        btn.classList.add('used');
        btn.disabled = true;
        pos++;
        if (pos >= ex.units.length) {
          cursor.remove();
          done({ score: accuracy(errors, ex.units.length), errors, items: ex.units.length });
        }
      } else {
        errors++;
        shake(btn);
      }
    });
    tiles.append(btn);
  }
  fill(container, 
    ...refHeader(verse, label),
    ex.distractors ? h('p', { class: 'muted small' }, `Careful — ${ex.distractors} tile${ex.distractors === 1 ? ' doesn’t' : 's don’t'} belong.`) : null,
    built,
    h('div', { class: 'spacer' }),
    tiles,
  );
}

export function renderAddrRef(container, ex, done) {
  const opts = h('div', { class: 'options list sans' });
  let answered = false;
  for (const o of ex.options) {
    const btn = h('button', { class: 'tile', type: 'button', 'data-answer': o === ex.answer ? '1' : null }, o);
    btn.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const correct = o === ex.answer;
      btn.classList.add(correct ? 'right' : 'wrong');
      if (!correct) {
        shake(btn);
        opts.querySelector('[data-answer="1"]')?.classList.add('right');
      }
      done({ correct, score: correct ? 1 : 0, errors: correct ? 0 : 1, items: 1, answer: ex.answer });
    });
    opts.append(btn);
  }
  fill(container, 
    h('div', { class: 'ex-label' }, 'Which reference?'),
    h('p', { class: 'scripture' }, ex.text),
    h('div', { class: 'spacer' }),
    opts,
  );
}

export function renderAddrText(container, ex, verses, done) {
  const opts = h('div', { class: 'options list' });
  let answered = false;
  const answer = ex.options.find((o) => o.id === ex.answerId);
  for (const o of ex.options) {
    const btn = h('button', { class: 'tile', type: 'button', 'data-answer': o.id === ex.answerId ? '1' : null }, o.text);
    btn.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const correct = o.id === ex.answerId;
      btn.classList.add(correct ? 'right' : 'wrong');
      if (!correct) {
        shake(btn);
        opts.querySelector('[data-answer="1"]')?.classList.add('right');
      }
      const picked = verses.find((v) => v.id === o.id);
      done({ correct, score: correct ? 1 : 0, errors: correct ? 0 : 1, items: 1, answer: answer.text, picked: picked?.reference });
    });
    opts.append(btn);
  }
  fill(container, 
    h('div', { class: 'ex-label' }, 'Which verse is it?'),
    h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, ex.reference)),
    h('div', { class: 'spacer' }),
    opts,
  );
}
