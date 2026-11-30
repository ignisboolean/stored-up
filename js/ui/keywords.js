import { h } from './dom.js';
import { splitWords, normalizeWord } from '../core/text.js';

/** The verse as tappable words; tapping toggles a key word. */
export function keywordEditor(text, indices, onChange) {
  const words = splitWords(text);
  const set = new Set(indices);
  const wrap = h('div', { class: 'kw-editor', role: 'group', 'aria-label': 'Key words — tap to toggle' });
  words.forEach((w, i) => {
    if (!normalizeWord(w)) {
      wrap.append(h('span', { style: { alignSelf: 'center' } }, w));
      return;
    }
    const b = h(
      'button',
      {
        type: 'button',
        class: set.has(i) ? 'on' : '',
        'aria-pressed': String(set.has(i)),
        onclick: () => {
          if (set.has(i)) set.delete(i);
          else set.add(i);
          b.classList.toggle('on', set.has(i));
          b.setAttribute('aria-pressed', String(set.has(i)));
          onChange([...set].sort((a, c) => a - c));
        },
      },
      w,
    );
    wrap.append(b);
  });
  return wrap;
}
