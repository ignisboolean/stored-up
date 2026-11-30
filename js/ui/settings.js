import { h, toast, toggleRow, segmented, stepper, confirmDialog, icon , fill } from './dom.js';
import { tabScreen, go } from './nav.js';
import { getDoc, setDoc, updateSettings, today } from './state.js';
import { daysBetween } from '../core/dates.js';
import { validateImport, mergeDocs } from '../core/backup.js';
import { migrate } from '../storage.js';
import { exportBackup, copyBackup } from './backup-ui.js';
import { speechSupported, voiceLog, isIOS } from './voice.js';
import { VERSION } from '../version.js';

function pctInput(value, onChange) {
  const input = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 50,
    max: 100,
    step: 1,
    value: Math.round(value * 100),
    style: { width: '92px', textAlign: 'center' },
    onchange: (e) => {
      const n = Math.min(100, Math.max(50, Math.round(Number(e.target.value) || 0)));
      e.target.value = n;
      onChange(n / 100);
    },
  });
  return h('div', { class: 'row', style: { gap: '6px' } }, input, h('span', { class: 'muted' }, '%'));
}

function backupSection() {
  const s = getDoc().settings;
  const t = today();
  const last = s.lastBackup ? daysBetween(s.lastBackup, t) : null;
  const lastText = last === null ? 'Never' : last === 0 ? 'Today' : last === 1 ? 'Yesterday' : `${last} days ago`;

  const importBox = h('div', { class: 'stack hidden' });
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json,text/plain', class: 'hidden' });
  const paste = h('textarea', { rows: 4, placeholder: 'Or paste backup JSON here', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' });

  const showImport = (text) => {
    const r = validateImport(text, today());
    importBox.classList.remove('hidden');
    if (!r.ok) {
      fill(importBox, h('p', { class: 'field-error' }, r.errors.join(' ')));
      return;
    }
    let incoming;
    try {
      incoming = migrate(r.doc, today());
    } catch (e) {
      fill(importBox, h('p', { class: 'field-error' }, e.message));
      return;
    }
    const n = incoming.verses.length;
    fill(importBox, 
      h('p', null, h('b', null, `${n} verse${n === 1 ? '' : 's'} found`), r.exportedAt ? ` in a backup from ${new Date(r.exportedAt).toLocaleDateString()}` : '', '.'),
      ...r.warnings.map((w) => h('p', { class: 'muted small' }, w)),
      h(
        'div',
        { class: 'actions-row' },
        h(
          'button',
          {
            class: 'btn btn-primary',
            onclick: () => {
              const { doc, added, updated } = mergeDocs(getDoc(), incoming, today());
              setDoc(doc);
              toast(`Merged: ${added} added, ${updated} updated.`);
              go('#/library');
            },
          },
          'Merge',
        ),
        h(
          'button',
          {
            class: 'btn btn-danger',
            onclick: async () => {
              const ok = await confirmDialog({
                title: 'Replace everything?',
                message: `Your current ${getDoc().verses.length} verses, history and streak on this phone will be replaced by the backup.`,
                confirmLabel: 'Replace',
                danger: true,
              });
              if (!ok) return;
              const cur = getDoc();
              setDoc({
                ...incoming,
                session: null,
                settings: { ...incoming.settings, voiceDetected: cur.settings.voiceDetected, lastBackup: cur.settings.lastBackup },
                meta: cur.meta,
              });
              toast('Backup restored.');
              go('#/');
            },
          },
          'Replace',
        ),
      ),
      h('p', { class: 'muted small' }, 'Merge matches verses by reference and translation and keeps the most recently reviewed copy. Replace swaps in the backup completely.'),
    );
  };

  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    showImport(await f.text());
    fileIn.value = '';
  });

  return h(
    'section',
    { class: 'card settings-group' },
    h('div', { class: 'setting' }, h('span', null, 'Last backup'), h('b', null, lastText)),
    h(
      'div',
      { class: 'setting col', style: { gap: '10px' } },
      h('button', { class: 'btn btn-primary btn-wide', onclick: async () => { await exportBackup(); go('#/settings'); } }, icon('share'), 'Export backup'),
      h('button', { class: 'btn btn-wide', onclick: async () => { await copyBackup(); go('#/settings'); } }, 'Copy backup to clipboard'),
    ),
    h(
      'div',
      { class: 'setting col', style: { gap: '10px' } },
      h('b', null, 'Import'),
      fileIn,
      h('button', { class: 'btn btn-wide', onclick: () => fileIn.click() }, 'Choose backup file…'),
      paste,
      h('button', { class: 'btn btn-wide', onclick: () => paste.value.trim() && showImport(paste.value) }, 'Check pasted backup'),
      importBox,
    ),
  );
}

/** Recent speech-recognition events (this app session only) for troubleshooting. */
function voiceDiagnostics() {
  const pre = h('pre', { class: 'voice-log' });
  const refresh = () => {
    const lines = voiceLog();
    const head = `speech API: ${speechSupported() ? 'yes' : 'no'} · iOS: ${isIOS() ? 'yes' : 'no'} · standalone: ${window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone ? 'yes' : 'no'}`;
    pre.textContent = [head, ...(lines.length ? lines : ['(no voice events yet — try a recite item first)'])].join('\n');
  };
  refresh();
  return h(
    'details',
    { class: 'setting col', ontoggle: refresh },
    h('summary', { class: 'muted small' }, 'Voice log (for troubleshooting)'),
    pre,
    h('button', {
      class: 'btn btn-small',
      onclick: async () => {
        refresh();
        try {
          await navigator.clipboard.writeText(pre.textContent);
          toast('Voice log copied.');
        } catch {
          toast('Couldn’t copy — take a screenshot instead.');
        }
      },
    }, 'Copy voice log'),
  );
}

export function renderSettings() {
  const s = getDoc().settings;
  const save = (patch) => updateSettings(patch);
  const saveThreshold = (k) => (v) => save({ thresholds: { ...getDoc().settings.thresholds, [k]: v } });

  const voiceNote = h('p', { class: 'muted small' });
  const describeVoice = () => {
    const cur = getDoc().settings;
    if (!speechSupported()) voiceNote.textContent = 'Speech recognition isn’t available in this browser, so keyboard dictation is used.';
    else if (cur.voiceMode !== 'auto') voiceNote.textContent = '';
    else if (cur.voiceDetected === 'speech') voiceNote.textContent = 'Auto: speech recognition works on this device.';
    else if (cur.voiceDetected === 'keyboard') voiceNote.textContent = 'Auto: speech recognition didn’t work here, so keyboard dictation is used.';
    else voiceNote.textContent = 'Auto: tries speech recognition first and falls back to keyboard dictation.';
  };
  describeVoice();

  const trIn = h('input', {
    type: 'text',
    value: s.defaultTranslation,
    autocapitalize: 'characters',
    autocorrect: 'off',
    spellcheck: 'false',
    style: { width: '110px', textAlign: 'center' },
    onchange: (e) => {
      const v = e.target.value.trim().toUpperCase() || 'ESV';
      e.target.value = v;
      save({ defaultTranslation: v, lastTranslation: v });
    },
  });

  return tabScreen(
    'gear',
    h('div', { class: 'topbar' }, h('h1', null, 'Settings')),

    h('h3', { class: 'section-title' }, 'Practice'),
    h(
      'section',
      { class: 'card settings-group' },
      h('div', { class: 'setting' }, h('span', null, 'New verses per day'), stepper(s.newPerDay, { min: 0, max: 5, onChange: (v) => save({ newPerDay: v }) })),
      h('div', { class: 'setting' }, h('span', null, 'Session length'), stepper(s.sessionLength, { min: 5, max: 40, step: 5, onChange: (v) => save({ sessionLength: v }), format: (v) => `${v}` })),
      h('div', { class: 'setting' }, h('span', null, 'Max reviews per day'), stepper(s.maxReviewsPerDay, { min: 10, max: 200, step: 10, onChange: (v) => save({ maxReviewsPerDay: v }) })),
      h('div', { class: 'setting' }, h('span', null, 'Default translation'), trIn),
      h('div', { class: 'setting' }, toggleRow('Quiet mode by default', s.quietDefault, (v) => save({ quietDefault: v }), 'Swap reciting aloud for word order.')),
      h('div', { class: 'setting' }, toggleRow('Say the reference first', s.sayReference !== false, (v) => save({ sayReference: v }), 'Before each exercise about a verse, say its reference out loud.')),
    ),

    h('h3', { class: 'section-title' }, 'Voice'),
    h(
      'section',
      { class: 'card settings-group' },
      h(
        'div',
        { class: 'setting col', style: { gap: '10px' } },
        segmented(
          [
            ['auto', 'Auto'],
            ['speech', 'Speech API'],
            ['keyboard', 'Keyboard'],
          ],
          s.voiceMode,
          (v) => {
            save({ voiceMode: v });
            describeVoice();
          },
        ),
        voiceNote,
        h('button', {
          class: 'btn btn-ghost btn-small',
          onclick: () => {
            save({ voiceDetected: null, voiceTimeouts: 0 });
            describeVoice();
            toast('Auto will test speech recognition again next time.');
          },
        }, 'Re-test auto detection'),
      ),
      voiceDiagnostics(),
    ),

    h('h3', { class: 'section-title' }, 'Grading'),
    h(
      'section',
      { class: 'card settings-group' },
      h('div', { class: 'setting' }, h('span', null, 'Got it at'), pctInput(s.thresholds.got, saveThreshold('got'))),
      h('div', { class: 'setting' }, h('span', null, 'Shaky at'), pctInput(s.thresholds.shaky, saveThreshold('shaky'))),
      h('div', { class: 'setting' }, h('span', null, 'New verse passes at'), pctInput(s.thresholds.learnPass, saveThreshold('learnPass'))),
    ),

    h('h3', { class: 'section-title' }, 'Backup'),
    backupSection(),

    h('p', { class: 'muted small center' }, `Stored Up ${VERSION} · Everything stays on this device.`),
  );
}
