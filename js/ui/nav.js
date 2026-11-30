import { h, icon } from './dom.js';

const TABS = [
  ['#/', 'home', 'Home'],
  ['#/library', 'book', 'Library'],
  ['#/add', 'plus', 'Add'],
  ['#/settings', 'gear', 'Settings'],
];

export function tabBar(active) {
  return h(
    'nav',
    { class: 'tabbar', 'aria-label': 'Main' },
    h(
      'div',
      { class: 'tabbar-inner' },
      TABS.map(([href, ic, label]) => h('a', { href, 'aria-current': active === ic ? 'page' : null }, icon(ic), label)),
    ),
  );
}

/** A screen wrapper with the tab bar. */
export function tabScreen(active, ...children) {
  const frag = document.createDocumentFragment();
  frag.append(h('main', { class: 'screen with-tabs' }, ...children), tabBar(active));
  return frag;
}

let leaveHooks = [];
/** Run `fn` when the current screen is replaced (e.g. stop the microphone). */
export function onLeave(fn) {
  leaveHooks.push(fn);
}
export function runLeave() {
  const hooks = leaveHooks;
  leaveHooks = [];
  hooks.forEach((f) => {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
}

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
