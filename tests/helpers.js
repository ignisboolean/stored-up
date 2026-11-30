import { createVerse, defaultDoc } from '../js/core/model.js';
import { parseReference } from '../js/core/reference.js';

export const TODAY = '2026-11-30';

export const SAMPLE = {
  'Eph 2:10': 'For we are his workmanship, created in Christ Jesus for good works, which God prepared beforehand, that we should walk in them.',
  'John 3:16': 'For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.',
  'Rom 8:28': 'And we know that for those who love God all things work together for good, for those who are called according to his purpose.',
  'Phil 4:13': 'I can do all things through him who strengthens me.',
  'Prov 3:5': 'Trust in the LORD with all your heart, and do not lean on your own understanding.',
  'Josh 1:9': 'Have I not commanded you? Be strong and courageous. Do not be frightened, and do not be dismayed, for the LORD your God is with you wherever you go.',
  'Ps 119:11': 'I have stored up your word in my heart, that I might not sin against you.',
  'Gal 2:20': 'I have been crucified with Christ. It is no longer I who live, but Christ who lives in me.',
};

let n = 0;
export function makeVerse(refStr, overrides = {}, today = TODAY) {
  const ref = parseReference(refStr).ref;
  const v = createVerse({ ref, translation: 'ESV', text: SAMPLE[refStr] || 'Some verse text goes right here today.', today, id: `v${++n}` });
  return { ...v, ...overrides };
}

export function makeDoc(verses = [], today = TODAY) {
  const d = defaultDoc(today);
  d.verses = verses;
  return d;
}

export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    map: m,
  };
}
