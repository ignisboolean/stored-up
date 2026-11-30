// Recite exercise: say the verse (speech API) or dictate it (keyboard mic),
// then see it graded word by word.

import { h, icon, progressBar, setProgress, toast , fill } from './dom.js';
import { gradeRecitation, gradeFromScore, nextUnsaidWord, GRADE_LABELS } from '../core/matcher.js';
import { splitWords } from '../core/text.js';
import { resolveMode, Listener, TIMEOUTS_BEFORE_KEYBOARD } from './voice.js';
import { getDoc, updateSettings } from './state.js';

/**
 * opts: { verse, context: 'review'|'learn'|'repeat'|'extra', onDone(result), registerCleanup(fn) }
 * result: { score, override, refSaid, refCorrect, exercise: 'recite' }
 */
export function renderRecite(container, { verse, context = 'review', onDone, registerCleanup }) {
  const settings = getDoc().settings;
  let mode = resolveMode(settings);
  let listener = null;
  let peeked = [];
  let transcript = '';

  registerCleanup?.(() => listener?.abort());

  const words = splitWords(verse.text);
  const meterText = h('span', null, '0% matched');
  const meterBar = progressBar(0, 'good');
  const peekStrip = h('p', { class: 'peek-strip muted' });
  const inputArea = h('div', { class: 'stack' });
  const doneBtn = h('button', { class: 'btn btn-primary btn-big', onclick: () => finish() }, 'Done');
  const peekBtn = h('button', { class: 'btn btn-big', onclick: () => peek() }, 'Peek');

  const live = (text) => {
    transcript = text;
    const r = gradeRecitation(verse.text, text, { ref: verse.ref });
    meterText.textContent = `${Math.round((r.matched / Math.max(1, r.total)) * 100)}% matched`;
    setProgress(meterBar, r.matched / Math.max(1, r.total));
  };

  const peek = () => {
    const r = gradeRecitation(verse.text, transcript, { ref: verse.ref });
    const i = nextUnsaidWord(r, peeked);
    if (i < 0) {
      toast('You’ve covered every word.');
      return;
    }
    peeked.push(i);
    const shown = peeked.slice(-3).map((k) => words[k]);
    fill(peekStrip, 'Next: ', h('b', null, shown[shown.length - 1]), peeked.length > 1 ? h('span', { class: 'small' }, `  (peeked ${peeked.length})`) : null);
  };

  // ----- input modes -----

  const keyboardUI = (note) => {
    const ta = h('textarea', {
      class: 'recite-box',
      rows: 6,
      placeholder: 'Tap the microphone on your keyboard and recite…',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Your recitation',
    });
    ta.value = transcript;
    ta.addEventListener('input', () => live(ta.value));
    fill(inputArea, 
      note ? h('p', { class: 'card notice warn small' }, note) : null,
      h('p', { class: 'muted' }, 'Tap the box, then tap the ', h('b', null, '🎤 microphone'), ' at the bottom of the iPhone keyboard and say the verse. Tap Done when you finish.'),
      ta,
    );
  };

  const fallBack = ({ reason, hard }) => {
    const s = getDoc().settings;
    if (s.voiceMode === 'auto') {
      if (hard) updateSettings({ voiceDetected: 'keyboard', voiceTimeouts: 0 });
      else {
        const n = (s.voiceTimeouts || 0) + 1;
        updateSettings({ voiceTimeouts: n, ...(n >= TIMEOUTS_BEFORE_KEYBOARD ? { voiceDetected: 'keyboard' } : {}) });
      }
    }
    mode = 'keyboard';
    const msg = hard
      ? 'Voice recognition isn’t available here, so use keyboard dictation instead.'
      : 'Didn’t hear anything, so use keyboard dictation instead.';
    keyboardUI(msg);
    console.info('Speech fallback:', reason);
  };

  const speechUI = () => {
    const mic = h('button', { class: 'mic', 'aria-label': 'Start reciting' }, icon('mic'));
    const status = h('p', { class: 'center muted' }, 'Tap the microphone, then say the verse.');
    const heard = h('p', { class: 'transcript center' });
    mic.addEventListener('click', () => {
      if (listener?.active) {
        transcript = `${listener.prior} ${listener.stop()}`.trim();
        live(transcript);
        mic.classList.remove('listening');
        fill(mic, icon('mic'));
        status.textContent = 'Paused. Tap to keep going, or Done to check.';
        return;
      }
      const prior = transcript;
      listener = new Listener({
        onText: (t) => {
          const full = `${prior} ${t}`.trim();
          heard.textContent = full;
          live(full);
        },
        onFirstResult: () => {
          const s = getDoc().settings;
          if (s.voiceMode === 'auto' && (s.voiceDetected !== 'speech' || s.voiceTimeouts)) updateSettings({ voiceDetected: 'speech', voiceTimeouts: 0 });
        },
        onFail: fallBack,
      });
      listener.prior = prior;
      mic.classList.add('listening');
      fill(mic, icon('stop'));
      status.textContent = 'Listening…';
      try {
        listener.start();
      } catch (e) {
        fallBack({ reason: 'start', hard: true });
      }
    });
    fill(inputArea, mic, status, heard);
  };

  const finish = () => {
    // Each tap of the mic starts a new listener whose text is appended to what came before.
    if (listener?.active) transcript = `${listener.prior} ${listener.stop()}`.trim();
    showResult();
  };

  // ----- result -----

  const showResult = () => {
    listener?.abort();
    const t = getDoc().settings.thresholds;
    const r = gradeRecitation(verse.text, transcript, { ref: verse.ref, peeked });
    const learn = context === 'learn';
    const grade = learn ? (r.score >= t.learnPass ? 'got' : 'missed') : gradeFromScore(r.score, t);
    const chipCls = grade === 'got' ? 'good' : grade === 'shaky' ? 'warn' : 'bad';
    const headline = learn
      ? grade === 'got'
        ? 'Learned — it moves into review.'
        : 'Not quite yet — we’ll practice it again tomorrow.'
      : { got: 'Well remembered.', shaky: 'Almost there.', missed: 'Let’s look at it again.' }[grade];

    const graded = h(
      'p',
      { class: 'graded' },
      r.words.map((w) =>
        h('span', { class: `w ${w.status}` }, h('span', null, w.text), w.status === 'substituted' && w.said ? h('small', null, w.said) : null),
      ),
    );

    let refLine = null;
    if (r.reference.said) {
      refLine = r.reference.correct
        ? h('p', { class: 'field-ok' }, `✓ Reference: ${r.reference.text}`)
        : h('p', { class: 'field-error' }, `Reference: you said ${r.reference.text}, it’s ${verse.reference}.`);
    }

    fill(container, 
      h('div', { class: 'ex-label' }, 'Recite'),
      h('div', { class: 'score-line' }, h('span', { class: 'pct' }, `${Math.round(r.score * 100)}%`), h('span', { class: `chip ${chipCls}` }, learn ? (grade === 'got' ? 'Passed' : 'Not yet') : GRADE_LABELS[grade])),
      h('p', { class: 'ex-title' }, headline),
      h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, verse.reference), h('span', { class: 'chip' }, verse.translation)),
      graded,
      h('div', { class: 'legend' }, h('span', { class: 'l-c' }, 'said'), h('span', { class: 'l-m' }, 'missed'), h('span', { class: 'l-s' }, 'different word')),
      refLine,
      r.extras ? h('p', { class: 'muted small' }, `${r.extras} extra word${r.extras === 1 ? '' : 's'}: ${r.extraWords.slice(0, 8).join(', ')}${r.extras > 8 ? '…' : ''}`) : null,
      h('div', { class: 'spacer' }),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn btn-primary btn-big', onclick: () => onDone({ exercise: 'recite', score: r.score, refSaid: r.reference.said, refCorrect: r.reference.correct }) }, 'Continue'),
        h(
          'div',
          { class: 'actions-row' },
          h('button', { class: 'btn', onclick: () => renderRecite(container, { verse, context, onDone, registerCleanup }) }, 'Retry'),
          grade !== 'got'
            ? h('button', { class: 'btn', onclick: () => onDone({ exercise: 'recite', score: Math.max(r.score, t.got), override: 'got', refSaid: r.reference.said, refCorrect: r.reference.correct }) }, 'I said it right')
            : null,
        ),
      ),
    );
  };

  // ----- layout -----

  fill(container, 
    h('div', { class: 'ex-label' }, context === 'learn' ? 'Recite · new verse' : 'Recite'),
    h('div', { class: 'ex-ref' }, h('span', { class: 'ref-big' }, verse.reference), h('span', { class: 'chip' }, verse.translation)),
    h('p', { class: 'muted' }, 'Say the verse from memory. You can say the reference too.'),
    h('div', { class: 'match-meter' }, h('div', { class: 'row' }, meterText, h('span', null, `${words.length} words`)), meterBar),
    inputArea,
    peekStrip,
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, h('div', { class: 'actions-row' }, peekBtn, doneBtn)),
  );
  if (mode === 'speech') speechUI();
  else keyboardUI();
}
