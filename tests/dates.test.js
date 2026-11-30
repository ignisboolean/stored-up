import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayStr, addDays, daysBetween, isDateStr, formatLocalDate, weekday } from '../js/core/dates.js';

test('todayStr uses local calendar fields, not UTC', () => {
  // 11:30pm local on Nov 30 is still Nov 30 locally, whatever the zone.
  const lateEvening = new Date(2026, 10, 30, 23, 30);
  assert.equal(todayStr(lateEvening), '2026-11-30');
  const earlyMorning = new Date(2026, 10, 30, 0, 5);
  assert.equal(todayStr(earlyMorning), '2026-11-30');
});

test('formatLocalDate pads months and days', () => {
  assert.equal(formatLocalDate(new Date(2026, 0, 5, 12)), '2026-01-05');
});

test('addDays crosses month, year and leap day boundaries', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-03-07', 2), '2026-03-09'); // US DST change weekend
  assert.equal(addDays('2026-01-01', 180), '2026-06-30');
});

test('daysBetween', () => {
  assert.equal(daysBetween('2026-11-30', '2026-12-01'), 1);
  assert.equal(daysBetween('2026-12-01', '2026-11-30'), -1);
  assert.equal(daysBetween('2026-03-01', '2026-04-01'), 31);
  assert.equal(daysBetween('2026-11-02', '2026-11-02'), 0);
});

test('isDateStr validates real dates', () => {
  assert.ok(isDateStr('2026-02-28'));
  assert.ok(!isDateStr('2026-02-30'));
  assert.ok(!isDateStr('2026-2-3'));
  assert.ok(!isDateStr(null));
});

test('weekday', () => {
  assert.equal(weekday('2026-11-30'), 1); // Monday
});
