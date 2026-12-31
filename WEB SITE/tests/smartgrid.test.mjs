import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageGrid, formatGridValue, sourceName, gridStatus, validGridTarget, gridIsFresh,
  appendGridHistory, gridSeries, isGridPending, gridTime } from '../src/lib/smartgrid.js';

test('target validation rejects empty, over-limit and excessive precision without silently clamping', () => {
  for (const v of ['5', '24', '12.34', 5, 24]) assert.equal(validGridTarget(v), true);
  for (const v of ['', ' ', '24.01', '4.99', '12.345', NaN, Infinity, null, true, '0', '-5', 'abc']) assert.equal(validGridTarget(v), false);
});
test('zero and unknown are distinct; PLTMH has ID zero', () => {
  assert.equal(formatGridValue(0), '0,00'); assert.equal(formatGridValue(null), '—');
  assert.equal(formatGridValue(undefined), '—'); assert.equal(formatGridValue(NaN), '—');
  assert.equal(sourceName(0), 'PLTMH'); assert.equal(gridStatus(0), 'OFF'); assert.equal(gridStatus(2), 'FAULT');
});
test('freshness uses elapsed client time with server age, independent of clock offset', () => {
  const s = { configured: true, connected: true, online: true, snapshot: { receivedAt: 1 }, ageMs: 3000, limits: { staleAfterMs: 8000 } };
  assert.equal(gridIsFresh(s, 4999), true); assert.equal(gridIsFresh(s, 5000), false);
  assert.equal(gridIsFresh({ ...s, telemetryError: 'invalid' }), false);
  assert.equal(gridIsFresh({ ...s, online: false }), false); assert.equal(gridIsFresh(null), false);
});
test('history samples live registers and keeps true zeros, without duplicate packets or fake offline values', () => {
  const snapshot = { sequence: 1, receivedAt: 1000, sources: [{ id: 0, vout: 0, iout: 0, power: 0 }, { id: 1, vout: 12, iout: 2, power: 24 }] };
  let rows = appendGridHistory([], snapshot, true, 5000);
  assert.equal(rows.length, 1); assert.equal(appendGridHistory(rows, snapshot, true, 10000).length, 1);
  rows = appendGridHistory(rows, snapshot, false, 10000);
  assert.equal(rows.length, 2); assert.equal(rows[1].gap, true);
  assert.equal(appendGridHistory(rows, snapshot, false, 15000).length, 2);
  assert.equal(appendGridHistory(rows, snapshot, true, 15000).length, 2, 'a cached packet after a gap is not a new sample');
  const series = gridSeries(rows, 'power');
  assert.deepEqual(series.map(s => s.name), ['PLTS', 'PLTMH', 'PLTB']);
  assert.equal(series[0].data[0].y, 24); assert.equal(series[1].data[0].y, 0);
  assert.equal(series[2].data[0].y, null); assert.equal(series[0].data[1].y, null);
});
test('history is bounded, sampled once per interval, and uses packet timestamp', () => {
  let rows = [];
  for (let i = 0; i < 200; i++) rows = appendGridHistory(rows, { sequence: i, receivedAt: i * 5000 - 20, sources: [] }, true, i * 5000);
  assert.equal(rows.length, 180); assert.equal(rows.at(-1).time, 199 * 5000 - 20);
  assert.equal(appendGridHistory(rows, { sequence: 500, receivedAt: 999999, sources: [] }, true, 199 * 5000 + 1), rows);
});
test('roles, waiting states and WIB formatting follow the operator page', () => {
  assert.equal(canManageGrid('dosen'), true); assert.equal(canManageGrid('praktikan'), false);
  assert.equal(canManageGrid(undefined), false); assert.equal(isGridPending({ status: 'publishing' }), true);
  assert.equal(isGridPending({ status: 'confirmed' }), false);
  assert.match(gridTime(Date.UTC(2026, 11, 2, 0, 0, 0)), /^07[.:]00[.:]00$/);
});
