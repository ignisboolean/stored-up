// Small seedable PRNG so tests are deterministic. The app uses Math.random.

export function seededRandom(seed = 1) {
  let a = seed >>> 0 || 1;
  return function mulberry32() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

/** Weighted pick: items with weight(item) > 0. */
export function weightedPick(arr, weight, rng = Math.random) {
  const ws = arr.map(weight);
  const total = ws.reduce((s, w) => s + w, 0);
  if (total <= 0) return pick(arr, rng);
  let r = rng() * total;
  for (let i = 0; i < arr.length; i++) {
    r -= ws[i];
    if (r < 0) return arr[i];
  }
  return arr[arr.length - 1];
}

export function randomId(rng = Math.random) {
  return Date.now().toString(36) + Math.floor(rng() * 1e9).toString(36);
}
