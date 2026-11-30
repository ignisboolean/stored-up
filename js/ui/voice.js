// Speech recognition with graceful fallback to keyboard dictation.
// Whether the Web Speech API works inside an iOS Home Screen web app is
// uncertain, so it's treated as an extra: started only from a tap, and any
// failure (missing, throws, permission errors, or silence for ~6 s) falls back.

export const NO_RESULT_TIMEOUT_MS = 6000;
const HARD_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);
export const TIMEOUTS_BEFORE_KEYBOARD = 2;

export function speechSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/** Which input mode to use given settings: 'speech' | 'keyboard'. */
export function resolveMode(settings) {
  if (settings.voiceMode === 'keyboard') return 'keyboard';
  if (!speechSupported()) return 'keyboard';
  if (settings.voiceMode === 'speech') return 'speech';
  return settings.voiceDetected === 'keyboard' ? 'keyboard' : 'speech';
}

/**
 * One listening session. Call start() from a tap handler.
 * callbacks: onText(fullText), onFirstResult(), onFail({ reason, hard })
 */
export class Listener {
  constructor({ onText, onFirstResult, onFail }) {
    this.onText = onText || (() => {});
    this.onFirstResult = onFirstResult || (() => {});
    this.onFail = onFail || (() => {});
    this.finals = [];
    this.interim = '';
    this.active = false;
    this.gotResult = false;
    this.rec = null;
    this.restarts = 0;
    this.timer = null;
  }

  text() {
    return [...this.finals, this.interim].join(' ').replace(/\s+/g, ' ').trim();
  }

  start() {
    this.active = true;
    this.gotResult = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.active && !this.gotResult) this.fail('timeout', false);
    }, NO_RESULT_TIMEOUT_MS);
    this._spawn();
  }

  _spawn() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec;
    try {
      rec = new R();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false; // continuous mode is unreliable on iOS; we restart on "end" instead
      rec.maxAlternatives = 1;
    } catch (e) {
      this.fail('construct', true);
      return;
    }
    rec.onresult = (e) => {
      if (!this.active) return; // late results after Done were already captured as interim
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r[0]?.transcript || '';
        if (r.isFinal) {
          if (t.trim()) this.finals.push(t.trim());
        } else interim += t;
      }
      this.interim = interim.trim();
      if (!this.gotResult && (this.interim || this.finals.length)) {
        this.gotResult = true;
        clearTimeout(this.timer);
        this.onFirstResult();
      }
      this.onText(this.text());
    };
    rec.onerror = (e) => {
      if (HARD_ERRORS.has(e.error)) this.fail(e.error, true);
      // 'no-speech', 'aborted', 'network': let onend decide whether to restart
    };
    rec.onend = () => {
      if (this.interim) {
        // Some engines end without marking the last chunk final.
        this.finals.push(this.interim);
        this.interim = '';
      }
      if (!this.active) return;
      if (++this.restarts > 60) {
        this.fail('too-many-restarts', false);
        return;
      }
      this._spawn();
    };
    this.rec = rec;
    try {
      rec.start();
    } catch (e) {
      this.fail('start', true);
    }
  }

  fail(reason, hard) {
    if (!this.active) return;
    this.stop();
    this.onFail({ reason, hard });
  }

  /** Stop listening; returns everything heard. */
  stop() {
    this.active = false;
    clearTimeout(this.timer);
    try {
      this.rec?.stop();
    } catch {}
    if (this.interim) {
      this.finals.push(this.interim);
      this.interim = '';
    }
    return this.text();
  }

  abort() {
    this.active = false;
    clearTimeout(this.timer);
    try {
      this.rec?.abort();
    } catch {}
  }
}
