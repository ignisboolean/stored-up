// Local calendar dates as "YYYY-MM-DD" strings.
// Never derive "today" from toISOString(): that is UTC and flips to tomorrow
// in the evening for anyone west of Greenwich.

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');

/** Format a Date using its LOCAL calendar fields. */
export function formatLocalDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today's local date string. `now` is injectable for tests. */
export function todayStr(now = new Date()) {
  return formatLocalDate(now);
}

export function isDateStr(s) {
  if (typeof s !== 'string') return false;
  const m = RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function toUTC(s) {
  const m = RE.exec(s);
  if (!m) throw new Error(`Invalid date string: ${s}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

function fromUTC(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Pure calendar arithmetic (no time zones involved). */
export function addDays(s, n) {
  return fromUTC(toUTC(s) + n * DAY_MS);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}

/** Day of week for a date string, 0 = Sunday. */
export function weekday(s) {
  return new Date(toUTC(s)).getUTCDay();
}

export function minDate(a, b) {
  return a <= b ? a : b;
}

export function maxDate(a, b) {
  return a >= b ? a : b;
}
