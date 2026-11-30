// Tiny DOM helpers. User text always goes through textContent, never innerHTML.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else if (k === 'html') el.innerHTML = v; // static, trusted markup only (icons)
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `ico ${cls}`;
  span.setAttribute('aria-hidden', 'true');
  span.style.display = 'inline-flex';
  span.innerHTML = ICONS[name] || '';
  return span;
}

const S = (body, fill = false) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;

export const ICONS = {
  home: S('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
  book: S('<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z"/><path d="M12 6.5v13"/>'),
  plus: S('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  gear: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  close: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  back: S('<path d="M15 18l-6-6 6-6"/>'),
  mic: S('<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  stop: S('<rect x="6" y="6" width="12" height="12" rx="2"/>', true),
  flame: S('<path d="M12.6 2.2c.5 3.3-1.3 5.2-2.9 7-1.4 1.6-2.7 3.1-2.7 5.5C7 18 9.3 21 12.4 21c3.3 0 5.6-2.6 5.6-6 0-2.4-1.1-4.2-2.4-5.6.1 1.7-.5 3-1.7 3.6.6-3.6-.2-7.4-1.3-10.8Z"/>', true),
  snow: S('<path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5"/><path d="M9.5 3.5 12 5.5l2.5-2M9.5 20.5 12 18.5l2.5 2"/>'),
  search: S('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  check: S('<path d="M5 12.5 10 17l9-10"/>'),
  bulb: S('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/>'),
  share: S('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
};

let toastTimer = null;
export function toast(message, ms = 2600) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

/** Bottom-sheet confirmation. Resolves true/false. */
export function confirmDialog({ title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const close = (v) => {
      back.remove();
      resolve(v);
    };
    const back = h(
      'div',
      { class: 'modal-back', onclick: (e) => e.target === back && close(false) },
      h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
        h('h2', null, title),
        message ? h('p', { class: 'muted' }, message) : null,
        h(
          'div',
          { class: 'actions' },
          h('button', { class: `btn btn-big ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => close(true) }, confirmLabel),
          h('button', { class: 'btn btn-big btn-ghost', onclick: () => close(false) }, cancelLabel),
        ),
      ),
    );
    document.body.append(back);
  });
}

export function switchEl({ checked, onChange, label }) {
  const input = h('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: !!checked, onchange: (e) => onChange(e.target.checked) });
  return h('span', { class: 'switch' }, input, h('span', { class: 'track' }));
}

export function toggleRow(label, checked, onChange, hint) {
  return h(
    'label',
    { class: 'toggle' },
    h('span', { class: 'stack', style: { gap: '2px' } }, h('span', null, label), hint ? h('span', { class: 'muted small' }, hint) : null),
    switchEl({ checked, onChange, label }),
  );
}

export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'segmented', role: 'group' });
  for (const [val, label] of options) {
    wrap.append(
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(val === value),
          onclick: () => {
            wrap.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
            wrap.querySelector(`[data-v="${val}"]`).setAttribute('aria-pressed', 'true');
            onChange(val);
          },
          'data-v': val,
        },
        label,
      ),
    );
  }
  return wrap;
}

export function stepper(value, { min, max, step = 1, onChange, format = (v) => v }) {
  let v = value;
  const out = h('output', null, format(v));
  const set = (nv) => {
    v = Math.min(max, Math.max(min, nv));
    out.textContent = format(v);
    onChange(v);
  };
  return h(
    'div',
    { class: 'stepper' },
    h('button', { type: 'button', 'aria-label': 'Decrease', onclick: () => set(v - step) }, '−'),
    out,
    h('button', { type: 'button', 'aria-label': 'Increase', onclick: () => set(v + step) }, '+'),
  );
}

export function progressBar(fraction, cls = '') {
  const span = h('span', { style: { width: `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%` } });
  return h('div', { class: `progress ${cls}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(fraction * 100) }, span);
}

export function setProgress(bar, fraction) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  bar.firstChild.style.width = `${pct}%`;
  bar.setAttribute('aria-valuenow', pct);
}

export function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth; // restart animation
  el.classList.add('shake');
  if (navigator.vibrate) navigator.vibrate(30);
}

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function prettyDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Replace an element's children, skipping null/false (unlike native replaceChildren). */
export function fill(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}
