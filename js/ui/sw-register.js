// Registers the service worker and shows "Update available — tap to reload"
// when a new version has been installed and is waiting.

import { h } from './dom.js';

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload for updates, not when the very first worker takes control.
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker
    .register('./sw.js', { scope: './' })
    .then((reg) => {
      const prompt = (worker) => showUpdateBar(() => worker.postMessage({ type: 'SKIP_WAITING' }));
      if (reg.waiting && navigator.serviceWorker.controller) prompt(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) prompt(nw);
        });
      });
      // Check for a new version whenever the app comes back to the foreground.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch((e) => console.warn('Service worker registration failed', e));
}

function showUpdateBar(onTap) {
  if (document.querySelector('.update-bar')) return;
  const bar = h(
    'button',
    {
      class: 'update-bar',
      type: 'button',
      onclick: () => {
        bar.textContent = 'Updating…';
        onTap();
        // Fallback if controllerchange doesn't fire
        setTimeout(() => location.reload(), 1500);
      },
    },
    'Update available — tap to reload',
  );
  document.body.append(bar);
}
