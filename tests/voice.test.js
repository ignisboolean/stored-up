// Listener lifecycle against a fake SpeechRecognition (the real one only exists in browsers).

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  Listener, recognizerBusy, whenIdle, _resetVoiceForTests, voiceLog,
  NO_RESULT_TIMEOUT_MS, RESTART_DELAY_MS, END_GRACE_MS, MAX_EMPTY_RESTARTS,
} from '../js/ui/voice.js';

let instances;
class FakeRec {
  constructor() {
    instances.push(this);
    this.started = 0;
    this.aborted = false;
  }
  start() {
    if (FakeRec.throwOnStart) throw new Error('InvalidStateError');
    this.started++;
    this.onstart?.();
  }
  stop() {}
  abort() {
    this.aborted = true;
  }
  say(text, isFinal = true) {
    const result = [{ transcript: text }];
    result.isFinal = isFinal;
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
  end() {
    this.onend?.();
  }
  error(code) {
    this.onerror?.({ error: code });
  }
}

function make(opts = {}) {
  const events = { text: [], paused: [], failed: [], first: 0 };
  const l = new Listener({
    onText: (t) => events.text.push(t),
    onPause: (t) => events.paused.push(t),
    onFail: (f) => events.failed.push(f),
    onFirstResult: () => events.first++,
    autoRestart: false,
    ...opts,
  });
  return { l, events };
}

beforeEach(() => {
  instances = [];
  FakeRec.throwOnStart = false;
  globalThis.window = { webkitSpeechRecognition: FakeRec };
  _resetVoiceForTests();
  mock.timers.enable({ apis: ['setTimeout'] });
});
afterEach(() => {
  mock.timers.reset();
  delete globalThis.window;
});

test('iOS style: when recognition ends after a pause it does NOT restart without a tap', () => {
  const { l, events } = make();
  l.start();
  const [r1] = instances;
  r1.say('for we are');
  r1.end();
  mock.timers.tick(5000);
  assert.equal(instances.length, 1, 'no restart from onend');
  assert.deepEqual(events.paused, ['for we are']);
  assert.equal(l.active, false);
  assert.equal(recognizerBusy(), false);
  // the next tap resumes and keeps what was already heard
  l.start();
  assert.equal(instances.length, 2);
  instances[1].say('his workmanship');
  assert.equal(events.text.at(-1), 'for we are his workmanship');
  assert.equal(events.first, 1);
});

test('interim text left at end is kept', () => {
  const { l, events } = make();
  l.start();
  instances[0].say('created in Christ', false);
  instances[0].end();
  assert.deepEqual(events.paused, ['created in Christ']);
});

test('ending without ever hearing anything falls back (soft)', () => {
  const { l, events } = make();
  l.start();
  instances[0].error('no-speech');
  instances[0].end();
  assert.deepEqual(events.failed, [{ reason: 'ended-without-result', hard: false }]);
});

test('Done aborts the recognizer, ignores late results, and stays busy until end', () => {
  const { l, events } = make();
  l.start();
  const [r] = instances;
  r.say('for we are his', false);
  const text = l.stop();
  assert.equal(text, 'for we are his');
  assert.equal(r.aborted, true);
  r.say('for we are his workmanship'); // late result after Done
  assert.equal(events.text.at(-1), 'for we are his');
  assert.equal(recognizerBusy(), true);
  let idle = false;
  whenIdle(() => (idle = true));
  r.end();
  assert.equal(idle, true);
  assert.equal(recognizerBusy(), false);
});

test('if the engine never fires end after abort, the mic is released after a grace period', () => {
  const { l } = make();
  l.start();
  l.stop();
  assert.equal(recognizerBusy(), true);
  mock.timers.tick(END_GRACE_MS);
  assert.equal(recognizerBusy(), false);
  assert.ok(voiceLog().some((line) => /no 'end' after abort/.test(line)));
});

test('never two recognizers at once; stale events from the old one are ignored', () => {
  const a = make();
  a.l.start();
  const old = instances[0];
  const b = make();
  b.l.start(); // UI normally waits for idle; the listener still guards against overlap
  assert.equal(old.aborted, true);
  old.say('stale words'); // detached
  assert.deepEqual(b.events.text, []);
  instances[1].say('fresh words');
  assert.deepEqual(b.events.text, ['fresh words']);
  old.end?.(); // late end of the old one must not clear the new one's busy flag
  assert.equal(recognizerBusy(), true);
});

test('hard errors fall back immediately', () => {
  const { l, events } = make();
  l.start();
  instances[0].error('not-allowed');
  assert.deepEqual(events.failed, [{ reason: 'not-allowed', hard: true }]);
  assert.equal(l.active, false);
});

test('no result within the timeout falls back (soft)', () => {
  const { l, events } = make();
  l.start();
  mock.timers.tick(NO_RESULT_TIMEOUT_MS);
  assert.deepEqual(events.failed, [{ reason: 'timeout', hard: false }]);
});

test('start() throwing falls back (hard) and does not leave the mic busy', () => {
  FakeRec.throwOnStart = true;
  const { l, events } = make();
  l.start();
  assert.deepEqual(events.failed, [{ reason: 'start', hard: true }]);
  assert.equal(recognizerBusy(), false);
});

test('auto-restart (non-iOS) waits a moment, and gives up after repeated empty runs', () => {
  const { l, events } = make({ autoRestart: true });
  l.start();
  instances[0].say('for we are');
  instances[0].end();
  assert.equal(instances.length, 1, 'not restarted synchronously from onend');
  mock.timers.tick(RESTART_DELAY_MS);
  assert.equal(instances.length, 2);
  for (let k = 0; k <= MAX_EMPTY_RESTARTS; k++) {
    instances.at(-1).end();
    mock.timers.tick(RESTART_DELAY_MS);
  }
  assert.equal(instances.length, 2 + MAX_EMPTY_RESTARTS);
  assert.deepEqual(events.paused, ['for we are']);
});
