// Stored Up — boot and hash router.

import { initState, refreshDay, getDoc, update } from './ui/state.js';
import { runLeave } from './ui/nav.js';
import { h , fill } from './ui/dom.js';
import { renderHome } from './ui/home.js';
import { renderLibrary } from './ui/library.js';
import { renderVerse } from './ui/verse.js';
import { renderAdd } from './ui/add.js';
import { renderSettings } from './ui/settings.js';
import { renderSession } from './ui/session.js';
import { registerServiceWorker } from './ui/sw-register.js';
import { requestPersist } from './storage.js';

const root = document.getElementById('app');

const routes = [
  [/^#?\/?$/, () => renderHome()],
  [/^#\/library$/, () => renderLibrary()],
  [/^#\/verse\/(.+)$/, (id) => renderVerse(decodeURIComponent(id))],
  [/^#\/add$/, () => renderAdd('single')],
  [/^#\/add\/bulk$/, () => renderAdd('bulk')],
  [/^#\/settings$/, () => renderSettings()],
  [/^#\/session$/, () => renderSession()],
  [/^#\/practice\/(.+)$/, (id) => renderSession({ practiceId: decodeURIComponent(id) })],
];

function route() {
  runLeave();
  const hash = location.hash || '#/';
  for (const [re, render] of routes) {
    const m = hash.match(re);
    if (m) {
      try {
        fill(root, render(...m.slice(1)));
      } catch (e) {
        console.error(e);
        fill(root, 
          h('main', { class: 'screen' }, h('h2', null, 'Something went wrong.'), h('p', { class: 'muted' }, String(e.message || e)), h('a', { class: 'btn', href: '#/' }, 'Home')),
        );
      }
      window.scrollTo(0, 0);
      return;
    }
  }
  location.replace('#/');
}

function boot() {
  try {
    initState();
  } catch (e) {
    fill(root, h('main', { class: 'screen' }, h('h2', null, 'Couldn’t load your data.'), h('p', { class: 'muted' }, String(e.message || e))));
    return;
  }
  window.addEventListener('hashchange', route);
  // A new day may have started while the app sat in the background.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const before = getDoc().daily.date;
    refreshDay();
    const hash = location.hash || '#/';
    if (getDoc().daily.date !== before && (hash === '#/' || hash === '#' || hash === '')) route();
  });
  route();

  if (!getDoc().meta.persistRequested) {
    requestPersist().finally(() => update((d) => ({ ...d, meta: { ...d.meta, persistRequested: true } })));
  }
  registerServiceWorker();
}

boot();
