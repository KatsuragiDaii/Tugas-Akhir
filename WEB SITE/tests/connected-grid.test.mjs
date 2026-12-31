import test from 'node:test';
import assert from 'node:assert/strict';
import { createVirtualGrid, updateVirtualLoad } from '../src/lib/virtual-grid.js';
import { connectedReference, calculateConnectedGrid, captureConnectedTrial, connectedTrialsCsv } from '../src/lib/connected-grid.js';
import { canReadGrid, canManageGrid, gridIsFresh } from '../src/lib/smartgrid.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function packet(patch = {}) {
 return { configured: true, connected: true, online: true, ageMs: 0, limits: { staleAfterMs: 8000 },
  snapshot: { targetVoltage: 24, overloadSource: 99, sequence: 5, receivedAt: 1796260000000,
   sources: [{ id: 0, status: 1, vout: 11.5, iout: 2 }, { id: 1, status: 1, vout: 12, iout: 1 }, { id: 2, status: 1, vout: 13, iout: 3 }] }, ...patch };
}
test('all nine loads follow selected actual Vout, not target or sum/average of converter outputs', () => {
 const s = packet(), config = createVirtualGrid();
 const ref = connectedReference(s, 0), result = calculateConnectedGrid(config, ref);
 assert.equal(ref.name, 'PLTMH'); assert.equal(ref.voltage, 11.5); assert.equal(result.voltage, 11.5);
 near(result.loads[0].current, 11.5 / 12); near(result.totalPower, 63 * (11.5 / 12) ** 2);
 assert.ok(result.loads.every(load => load.voltage === 11.5));
 const changed = structuredClone(s); changed.snapshot.sources[0].vout = 23;
 near(calculateConnectedGrid(config, connectedReference(changed, 0)).totalPower, result.totalPower * 4);
});
test('setpoint echo alone never changes calculated load voltage or power', () => {
 const config = createVirtualGrid(), s = packet(); const before = calculateConnectedGrid(config, connectedReference(s, 1));
 s.snapshot.targetVoltage = 5;
 const after = calculateConnectedGrid(config, connectedReference(s, 1));
 assert.equal(after.totalPower, before.totalPower); assert.equal(after.voltage, 12);
});
test('measurement outside the command range is preserved; zero is valid telemetry', () => {
 for (const voltage of [0, 24.25, 30, 655.35]) {
  const s = packet(); s.snapshot.sources[1].vout = voltage;
  const ref = connectedReference(s, 1); assert.equal(ref.ready, true);
  const result = calculateConnectedGrid(createVirtualGrid(), ref);
  assert.equal(result.voltage, voltage); near(result.loads[0].power, voltage ** 2 / 12);
 }
});
test('missing source, API error, offline, invalid telemetry and stale data cannot run or record practicum', () => {
 const cases = [[null, 1], [packet(), null], [packet({ configured: false }), 1], [packet({ connected: false }), 1],
  [packet({ online: false }), 1], [packet({ telemetryError: 'bad packet' }), 1], [packet({ ageMs: 8000 }), 1],
  [packet(), 1, 8000], [packet(), 1, 0, 'fetch failed']];
 for (const args of cases) {
  const ref = connectedReference(...args); assert.equal(ref.ready, false);
  const result = calculateConnectedGrid(createVirtualGrid(), ref);
  assert.equal(result.totalPower, null); assert.equal(result.voltage, null); assert.equal(result.energizedCount, null);
  assert.ok(result.loads.every(load => load.power === null && load.current === null && load.color === '#64748b'));
  assert.throws(() => captureConnectedTrial(createVirtualGrid(), ref, 'offline'));
 }
});
test('selected OFF, FAULT, overload and invalid Vout pause; unrelated source fault does not change chosen reference', () => {
 for (const status of [0, 2, 9]) { const s = packet(); s.snapshot.sources[0].status = status; assert.equal(connectedReference(s, 0).ready, false); }
 for (const value of [undefined, null, '12', NaN, Infinity, -1, 655.36]) { const s = packet(); s.snapshot.sources[0].vout = value; assert.equal(connectedReference(s, 0).ready, false); }
 const s = packet(); s.snapshot.overloadSource = 0; assert.equal(connectedReference(s, 0).ready, false); assert.equal(connectedReference(s, 1).ready, true);
 s.snapshot.sources[0].status = 2; assert.equal(connectedReference(s, 1).ready, true);
});
test('reconnection recalculates from fresh voltage and preserves resistor configuration without a 12V fallback', () => {
 const config = updateVirtualLoad(createVirtualGrid(), 'A1', { resistance: 48 });
 const offline = calculateConnectedGrid(config, connectedReference(packet({ online: false }), 1));
 assert.equal(offline.loads[0].resistance, 48); assert.equal(offline.loads[0].power, null);
 const s = packet(); s.snapshot.sources[1].vout = 18;
 const live = calculateConnectedGrid(config, connectedReference(s, 1));
 assert.equal(live.loads[0].resistance, 48); near(live.loads[0].power, 18 ** 2 / 48);
});
test('freshness includes elapsed response time and rejects absent/bad limits and age', () => {
 assert.equal(gridIsFresh(packet({ ageMs: 1000 }), 6999), true);
 assert.equal(gridIsFresh(packet({ ageMs: 1000 }), 7000), false);
 for (const patch of [{ connected: false }, { configured: false }, { limits: null }, { ageMs: -1 }, { ageMs: NaN }]) assert.equal(gridIsFresh(packet(patch)), false);
});
test('trial records immutable sensor provenance and clearly separates calculated loads in CSV', () => {
 const s = packet(), config = createVirtualGrid(), ref = connectedReference(s, 1);
 const trial = captureConnectedTrial(config, ref, '=unsafe,"name"', 1796260001000);
 s.snapshot.sources[1].vout = 18; ref.source.iout = 99; config.loads.A1.resistance = 120;
 assert.equal(trial.reference.voltage, 12); assert.equal(trial.reference.source.iout, 1); assert.equal(trial.loads[0].resistance, 12);
 const csv = connectedTrialsCsv([trial]); assert.ok(csv.startsWith('\uFEFF')); assert.equal(csv.split('\r\n').length, 10);
 assert.ok(csv.includes('"Vout_aktual_V"')); assert.ok(csv.includes('"I_beban_perhitungan_A"'));
 assert.ok(csv.includes('"PLTS"')); assert.ok(csv.includes('"5","12","1","24"'));
 assert.ok(csv.includes('"\'=unsafe,""name"""'));
});
test('student and plant accounts can read live state while physical controls remain staff-only', () => {
 for (const role of ['praktikan', 'plts', 'pltmh', 'pltb']) { assert.equal(canReadGrid(role), true); assert.equal(canManageGrid(role), false); }
 assert.equal(canReadGrid('dosen'), true); assert.equal(canManageGrid('dosen'), true); assert.equal(canReadGrid('unknown'), false);
});
