import { h, icon, reducedMotion } from './dom.js';

/** Flame + streak number that counts up from `before` to `after`. */
export function streakCelebration(before, after, increased) {
  const flame = icon('flame', 'flame');
  const count = h('div', { class: 'count' }, increased && !reducedMotion() ? before : after);
  const label = h('div', { class: 'label' }, `day streak`);
  const wrap = h('div', { class: 'celebrate', role: 'img', 'aria-label': `${after} day streak` }, flame, count, label);
  if (increased && !reducedMotion()) {
    requestAnimationFrame(() => flame.classList.add('go'));
    setTimeout(() => {
      count.textContent = after;
      count.classList.add('bump');
      if (navigator.vibrate) navigator.vibrate([20, 40, 30]);
    }, 650);
  }
  return wrap;
}
