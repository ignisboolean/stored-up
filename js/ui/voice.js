// Speech recognition with graceful fallback to keyboard dictation.
//
// iOS Safari's Web Speech API is fragile: starting recognition outside a tap,
// restarting straight from `onend`, or starting a new recognizer before the
// previous one has fully ended can leave the speech service wedged until the
// page reloads ("works once, then never again"). So:
//   - only one recognizer exists at a time, and a new one never starts until
//     the previous one has fired `end` (the mic button waits for that);
//   - on iOS we never restart without a tap: when iOS ends recognition after a
//     pause, the recitation pauses and the next tap continues it;
//   - handlers of finished recognizers are detached so stale events can't leak;
//   - everything is written to a small in-memory log (Settings → Voice).

export const NO_RESULT_TIMEOUT_MS = 6000;
export const TIMEOUTS_BEFORE_KEYBOARD = 2;
export const RESTART_DELAY_MS = 300;
export const MAX_EMPTY_RESTARTS = 4;
export const END_GRACE_MS = 1500;
const HARD_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);

// ---------- diagnostics ----------

const LOG = [];
export function voiceLog() {
  return LOG.slice();
}
export function logVoice(msg) {
  const d = new Date();
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`;
  LOG.push(`${t} ${msg}`);
  if (LOG.length > 120) LOG.shift();
}

// ---------- environment ----------

const env = () => (typeof window !== 'undefined' ? window : {});

export function isIOS() {
  const n = typeof navigator !== 'undefined' ? navigator : null;
  if (!n) return false;
  return /iPad|iPhone|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
}

export function speechSupported() {
  const w = env();
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/** Which input mode to use given settings: 'speech' | 'keyboard'. */
export function resolveMode(settings) {
  if (settings.voiceMode === 'keyboard') return 'keyboard';
  if (!speechSupported()) return 'keyboard';
  if (settings.voiceMode === 'speech') return 'speech';
  return settings.voiceDetected === 'keyboard' ? 'keyboard' : 'speech';
}

// ---------- the single live recognizer ----------

let liveRec = null; // started and has not fired 'end' yet
let idleWaiters = [];

/** True while a recognizer is still running or shutting down. */
export function recognizerBusy() {
  return !!liveRec;
}

/** Call fn once no recognizer is running (immediately if idle). Returns an unsubscribe. */
export function whenIdle(fn) {
  if (!liveRec) {
    fn();
    return () => {};
  }
  idleWaiters.push(fn);
  return () => {
    idleWaiters = idleWaiters.filter((f) => f !== fn);
  };
}

function markEnded(rec) {
  if (liveRec !== rec) return;
  liveRec = null;
  const waiters = idleWaiters;
  idleWaiters = [];
  waiters.forEach((f) => {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
}

function detach(rec) {
  rec.onresult = rec.onerror = rec.onstart = rec.onaudiostart = rec.onspeechstart = rec.onnomatch = null;
  // keep onend so the busy flag still clears when the engine finally ends
}

/**
 * One recitation. Call start() from a tap handler only.
 * callbacks:
 *   onText(fullText)       – everything heard so far in this listener
 *   onFirstResult()        – speech recognition demonstrably works here
 *   onPause(fullText)      – recognition ended by itself; a tap continues it
 *   onFail({reason, hard}) – give up on speech for this item
 * options.autoRestart: restart after `end` without a tap (default: not on iOS)
 */
export class Listener {
  constructor({ onText, onFirstResult, onPause, onFail, autoRestart = !isIOS() } = {}) {
    this.onText = onText || (() => {});
    this.onFirstResult = onFirstResult || (() => {});
    this.onPause = onPause || (() => {});
    this.onFail = onFail || (() => {});
    this.autoRestart = autoRestart;
    this.finals = [];
    this.interim = '';
    this.active = false;
    this.gotResult = false;
    this.rec = null;
    this.emptyRestarts = 0;
    this.timer = null;
    this.restartTimer = null;
  }

  text() {
    return [...this.finals, this.interim].join(' ').replace(/\s+/g, ' ').trim();
  }

  /** Start (or resume after a pause). Must run inside a tap handler. */
  start() {
    this.active = true;
    clearTimeout(this.timer);
    if (!this.gotResult) {
      this.timer = setTimeout(() => {
        if (this.active && !this.gotResult) this.fail('timeout', false);
      }, NO_RESULT_TIMEOUT_MS);
    }
    this._spawn();
  }

  _spawn() {
    const w = env();
    const R = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (liveRec) {
      // Shouldn't happen (the UI waits for idle), but never run two at once.
      logVoice('aborting a recognizer that was still running');
      const old = liveRec;
      detach(old);
      try {
        old.abort();
      } catch {}
      markEnded(old);
    }
    let rec;
    try {
      rec = new R();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false; // continuous mode is unreliable on iOS
      rec.maxAlternatives = 1;
    } catch (e) {
      logVoice(`constructor threw: ${e && e.message}`);
      this.fail('construct', true);
      return;
    }
    this.rec = rec;
    let heardThisRun = false;

    rec.onstart = () => logVoice('start');
    rec.onaudiostart = () => logVoice('audiostart');
    rec.onspeechstart = () => logVoice('speechstart');
    rec.onresult = (e) => {
      if (rec !== this.rec || !this.active) return; // stale or after Done
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = (r[0] && r[0].transcript) || '';
        if (r.isFinal) {
          if (t.trim()) this.finals.push(t.trim());
        } else interim += t;
      }
      this.interim = interim.trim();
      if (this.interim || this.finals.length) {
        heardThisRun = true;
        if (!this.gotResult) {
          this.gotResult = true;
          clearTimeout(this.timer);
          logVoice('first result');
          this.onFirstResult();
        }
      }
      this.onText(this.text());
    };
    rec.onerror = (e) => {
      logVoice(`error: ${e.error}${e.message ? ` (${e.message})` : ''}`);
      if (rec !== this.rec) return;
      if (HARD_ERRORS.has(e.error)) this.fail(e.error, true);
      // 'no-speech', 'aborted', 'network': handled when 'end' arrives
    };
    rec.onend = () => {
      logVoice('end');
      markEnded(rec);
      detach(rec);
      rec.onend = null;
      if (rec !== this.rec) return;
      if (this.interim) {
        // Some engines end without marking the last chunk final.
        this.finals.push(this.interim);
        this.interim = '';
        this.onText(this.text());
      }
      if (!this.active) return;
      if (this.autoRestart) {
        this.emptyRestarts = heardThisRun ? 0 : this.emptyRestarts + 1;
        if (this.emptyRestarts <= MAX_EMPTY_RESTARTS) {
          clearTimeout(this.restartTimer);
          this.restartTimer = setTimeout(() => {
            if (this.active && !liveRec) this._spawn();
          }, RESTART_DELAY_MS);
          return;
        }
      }
      // No restart without a tap: pause (or fail if nothing was ever heard).
      if (!this.gotResult) {
        this.fail('ended-without-result', false);
        return;
      }
      this.active = false;
      clearTimeout(this.timer);
      logVoice('paused (tap to continue)');
      this.onPause(this.text());
    };

    liveRec = rec;
    try {
      rec.start();
      logVoice('start() called');
    } catch (e) {
      logVoice(`start() threw: ${e && (e.name || e.message)}`);
      markEnded(rec);
      detach(rec);
      this.fail('start', true);
    }
  }

  fail(reason, hard) {
    if (!this.active && reason !== 'start' && reason !== 'construct') return;
    logVoice(`fallback: ${reason}${hard ? ' (hard)' : ''}`);
    this._shutdown();
    this.onFail({ reason, hard });
  }

  _shutdown() {
    this.active = false;
    clearTimeout(this.timer);
    clearTimeout(this.restartTimer);
    const rec = this.rec;
    if (rec && liveRec === rec) {
      // abort() releases the microphone fastest; 'end' will clear the busy flag
      try {
        rec.abort();
      } catch {}
      // If the engine never fires 'end' (seen on iOS), don't block the mic forever.
      setTimeout(() => {
        if (liveRec === rec) {
          logVoice(`no 'end' after abort; releasing anyway`);
          detach(rec);
          rec.onend = null;
          markEnded(rec);
        }
      }, END_GRACE_MS);
    }
  }

  /** Stop listening (Done / pause tap); returns everything heard. */
  stop() {
    if (this.interim) {
      this.finals.push(this.interim);
      this.interim = '';
    }
    this._shutdown();
    return this.text();
  }

  abort() {
    this._shutdown();
  }
}

/** Test helper: forget the live recognizer. */
export function _resetVoiceForTests() {
  liveRec = null;
  idleWaiters = [];
  LOG.length = 0;
}
