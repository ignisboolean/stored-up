// Recite exercise: say the verse (speech API) or dictate it (keyboard mic),
// then see it graded word by word.

import { h, icon, progressBar, setProgress, toast , fill } from './dom.js';
import { gradeRecitation, gradeFromScore, nextUnsaidWord, GRADE_LABELS } from '../core/matcher.js';
import { splitWords } from '../core/text.js';
import { firstLetters, capHintedScore } from '../core/exercises.js';
import { resolveMode, Listener, TIMEOUTS_BEFORE_KEYBOARD, recognizerBusy, whenIdle } from './voice.js';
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
  const peekBtn = h('button', { type: 'button', class: 'btn btn-small hint-btn', onclick: () => peek() }, icon('bulb'), 'Peek next word');
  // First-letters hint: "F w a h w, c i C J…". Using it caps the grade at Shaky.
  let usedFirstLetters = false;
  const lettersBox = h('p', { class: 'first-letters hidden', 'aria-live': 'polite' }, firstLetters(verse.text));
  const lettersBtn = h('button', {
    type: 'button',
    class: 'btn btn-small hint-btn',
    onclick: () => {
      usedFirstLetters = true;
      const show = lettersBox.classList.toggle('hidden') === false;
      fill(lettersBtn, icon('bulb'), show ? 'Hide letters' : 'First letters');
    },
  }, icon('bulb'), 'First letters');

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
    heard.textContent = transcript;

    const showIdle = (msg) => {
      mic.classList.remove('listening');
      mic.disabled = false;
      fill(mic, icon('mic'));
      status.textContent = msg;
    };

    // Never start while a previous recognizer is still shutting down (iOS wedges).
    let unsubscribe = () => {};
    if (recognizerBusy()) {
      mic.disabled = true;
      status.textContent = 'Getting the microphone ready…';
      unsubscribe = whenIdle(() => showIdle('Tap the microphone, then say the verse.'));
      registerCleanup?.(() => unsubscribe());
    }

    // One listener per recitation; tapping the mic again resumes it.
    listener = new Listener({
      onText: (t) => {
        heard.textContent = t;
        live(t);
      },
      onFirstResult: () => {
        const s = getDoc().settings;
        if (s.voiceMode === 'auto' && (s.voiceDetected !== 'speech' || s.voiceTimeouts)) updateSettings({ voiceDetected: 'speech', voiceTimeouts: 0 });
      },
      onPause: (t) => {
        live(t);
        showIdle('Paused — tap the microphone to keep going, or Done to check.');
      },
      onFail: fallBack,
    });

    mic.addEventListener('click', () => {
      if (listener.active) {
        live(listener.stop());
        showIdle('Paused — tap the microphone to keep going, or Done to check.');
        return;
      }
      if (recognizerBusy()) {
        // still shutting down from a moment ago; ask for another tap shortly
        mic.disabled = true;
        status.textContent = 'Getting the microphone ready…';
        unsubscribe = whenIdle(() => showIdle('Ready — tap the microphone.'));
        return;
      }
      mic.classList.add('listening');
      fill(mic, icon('stop'));
      status.textContent = 'Listening…';
      listener.start();
    });
    fill(inputArea, mic, status, heard);
  };

  const finish = () => {
    if (listener?.active) transcript = listener.stop();
    showResult();
  };

  // ----- result -----

  const showResult = () => {
    listener?.abort();
    const t = getDoc().settings.thresholds;
    const r = gradeRecitation(verse.text, transcript, { ref: verse.ref, peeked });
    const learn = context === 'learn';
    const score = usedFirstLetters ? capHintedScore(r.score, t, { learn }) : r.score;
    const grade = learn ? (score >= t.learnPass ? 'got' : 'missed') : gradeFromScore(score, t);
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
      usedFirstLetters || peeked.length
        ? h('p', { class: 'muted small' }, [
            usedFirstLetters
              ? learn
                ? 'First-letter hint used — tap Retry to try it without letters.'
                : 'First-letter hint used — counts as Shaky at best.'
              : null,
            peeked.length ? `Peeked at ${peeked.length} word${peeked.length === 1 ? '' : 's'} (counted as missed).` : null,
          ].filter(Boolean).join(' '))
        : null,
      r.extras ? h('p', { class: 'muted small' }, `${r.extras} extra word${r.extras === 1 ? '' : 's'}: ${r.extraWords.slice(0, 8).join(', ')}${r.extras > 8 ? '…' : ''}`) : null,
      h('div', { class: 'spacer' }),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn btn-primary btn-big', onclick: () => onDone({ exercise: 'recite', score, refSaid: r.reference.said, refCorrect: r.reference.correct }) }, 'Continue'),
        h(
          'div',
          { class: 'actions-row' },
          h('button', { class: 'btn', onclick: () => renderRecite(container, { verse, context, onDone, registerCleanup }) }, 'Retry'),
          grade !== 'got' && !usedFirstLetters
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
    lettersBox,
    h('div', { class: 'spacer' }),
    h('div', { class: 'hint-row' }, peekBtn, lettersBtn),
    h('div', { class: 'actions' }, doneBtn),
  );
  if (mode === 'speech') speechUI();
  else keyboardUI();
}
