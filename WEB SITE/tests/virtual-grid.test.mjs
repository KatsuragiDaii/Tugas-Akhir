import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VIRTUAL_LOADS, createVirtualGrid, calculateVirtualGrid, updateVirtualLoad, applyVirtualPreset,
  heatColor, captureVirtualTrial, virtualTrialsCsv, validResistance, validVirtualVoltage } from '../src/lib/virtual-grid.js';
import { createVirtualGridModel } from '../src/components/smartgrid/virtual-grid-model.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('three clusters each have three uniquely identified adjustable resistors', () => {
  const state = createVirtualGrid(), result = calculateVirtualGrid(state);
  assert.equal(new Set(VIRTUAL_LOADS.map(load => load.id)).size, 9);
  assert.deepEqual(result.clusters.map(c => [c.id, c.loads.length]), [['A', 3], ['B', 3], ['C', 3]]);
  assert.deepEqual(result.clusters[0].loads.map(load => load.resistance), [12, 24, 48]);
});
test('balanced 12 V circuit obeys Ohm, Joule, current conservation and power conservation', () => {
  const r = calculateVirtualGrid(createVirtualGrid());
  assert.deepEqual(r.loads.slice(0, 3).map(load => load.power), [12, 6, 3]);
  assert.deepEqual(r.loads.slice(0, 3).map(load => load.current), [1, 0.5, 0.25]);
  for (const c of r.clusters) { near(c.power, 21); near(c.current, 1.75); near(c.share, 100 / 3); }
  near(r.totalPower, 63); near(r.totalCurrent, 5.25); near(r.voltage * r.totalCurrent, r.totalPower);
  near(r.equivalentResistance, 12 / 5.25);
});
test('doubling voltage doubles every branch current and quadruples power', () => {
  const state = createVirtualGrid(), a = calculateVirtualGrid(state), b = calculateVirtualGrid({ ...state, voltage: 24 });
  b.loads.forEach((load, i) => { near(load.current, a.loads[i].current * 2); near(load.power, a.loads[i].power * 4); });
  near(b.totalPower, 252);
});
test('doubling one resistance halves its current/power without disturbing other parallel branches', () => {
  const state = createVirtualGrid(); const changed = updateVirtualLoad(state, 'A1', { resistance: 24 });
  assert.equal(state.loads.A1.resistance, 12, 'updates are immutable');
  const a = calculateVirtualGrid(state), b = calculateVirtualGrid(changed);
  near(b.loads[0].power, 6); near(b.loads[0].current, 0.5);
  for (let i = 1; i < 9; i++) near(a.loads[i].current, b.loads[i].current);
});
test('opening one branch removes only its current and keeps real zeros distinct', () => {
  const r = calculateVirtualGrid(updateVirtualLoad(createVirtualGrid(), 'A1', { enabled: false }));
  near(r.totalPower, 51); near(r.totalCurrent, 4.25); assert.equal(r.energizedCount, 8);
  const off = r.loads[0]; assert.equal(off.current, 0); assert.equal(off.power, 0); assert.equal(off.voltage, 0);
  assert.equal(off.color, '#64748b'); assert.equal(r.loads[1].voltage, 12);
});
test('catu OFF and zero voltage eliminate power while retaining the configured resistors', () => {
  for (const patch of [{ powerOn: false }, { voltage: 0 }]) {
    const r = calculateVirtualGrid({ ...createVirtualGrid(), ...patch });
    assert.equal(r.totalPower, 0); assert.equal(r.totalCurrent, 0); assert.equal(r.energizedCount, 0);
    assert.ok(r.loads.every(load => !load.energized && load.color === '#64748b'));
    assert.ok(r.clusters.every(cluster => cluster.share === 0));
    near(r.equivalentResistance, 12 / 5.25);
  }
});
test('all branches OFF has no infinite equivalent resistance or invalid percentages', () => {
  const r = calculateVirtualGrid(applyVirtualPreset(createVirtualGrid(), 'off'));
  assert.equal(r.equivalentResistance, null); assert.equal(r.totalPower, 0); assert.equal(r.totalCurrent, 0);
  assert.ok(r.clusters.every(c => c.enabledCount === 0 && c.share === 0));
});
test('dominant cluster preset changes distribution and preserves supply settings', () => {
  const state = applyVirtualPreset(createVirtualGrid(), 'dominant'); const r = calculateVirtualGrid(state);
  near(r.clusters[0].power, 42); near(r.clusters[1].power, 6.5); near(r.clusters[2].power, 6.5);
  near(r.clusters[0].share, 42 / 55 * 100);
  const preserved = applyVirtualPreset({ ...state, voltage: 24, powerOn: false }, 'balanced');
  assert.equal(preserved.voltage, 24); assert.equal(preserved.powerOn, false);
});
test('all numeric boundaries are finite and invalid resistor/catu values cannot be evaluated', () => {
  for (const n of [6, 12.5, 120]) assert.equal(validResistance(n), true);
  for (const n of [0, 5.9, 120.1, NaN, Infinity, '12', null]) assert.equal(validResistance(n), false);
  for (const n of [0, 12.1, 24]) assert.equal(validVirtualVoltage(n), true);
  for (const n of [-1, 24.1, NaN, '12']) assert.equal(validVirtualVoltage(n), false);
  assert.throws(() => updateVirtualLoad(createVirtualGrid(), 'A1', { resistance: 0 }));
  assert.throws(() => updateVirtualLoad(createVirtualGrid(), 'D1', { enabled: true }));
  assert.throws(() => calculateVirtualGrid({ ...createVirtualGrid(), voltage: Infinity }));
  const r = calculateVirtualGrid(updateVirtualLoad({ ...createVirtualGrid(), voltage: 24 }, 'A1', { resistance: 6 }));
  near(r.loads[0].power, 96); near(r.loads[0].current, 4);
});
test('fixed heatmap scale saturates at 24 W without changing the calculated values', () => {
  assert.equal(heatColor(0), '#2563eb'); assert.equal(heatColor(6), '#06b6d4');
  assert.equal(heatColor(12), '#22c55e'); assert.equal(heatColor(18), '#f59e0b');
  assert.equal(heatColor(24), '#ef4444'); assert.equal(heatColor(96), '#ef4444');
  assert.equal(heatColor(12, false), '#64748b');
  const r = calculateVirtualGrid({ ...createVirtualGrid(), voltage: 24 });
  assert.equal(r.loads[0].power, 48); assert.equal(r.loads[0].color, '#ef4444');
});
test('captured trials retain all nine V/R/I/P results after subsequent changes', () => {
  let state = createVirtualGrid(); const trial = captureVirtualTrial(state, '12 V', 1796173200000);
  state = updateVirtualLoad(state, 'A1', { resistance: 48 }); state.voltage = 24;
  assert.equal(trial.loads[0].resistance, 12); assert.equal(trial.voltage, 12); assert.equal(trial.totalPower, 63);
  assert.equal(trial.loads.length, 9); assert.equal(trial.clusters.length, 3);
});
test('CSV contains nine rows per experiment with raw numeric precision and quoted labels', () => {
  const records = [captureVirtualTrial(createVirtualGrid(), 'A, "uji"', 1796173200000), captureVirtualTrial({ ...createVirtualGrid(), powerOn: false }, 'OFF', 1796173201000)];
  const csv = virtualTrialsCsv(records);
  assert.ok(csv.startsWith('\uFEFF')); assert.equal(csv.split('\r\n').length, 19);
  assert.ok(csv.includes('"A, ""uji"""')); assert.ok(csv.includes('"1","1","12","12","12","1","12"'));
  assert.ok(csv.includes('"0","1","12","0","12","0","0"'));
  const guarded = virtualTrialsCsv([captureVirtualTrial(createVirtualGrid(), '=SUM(A1)', 0)]);
  assert.ok(guarded.includes('"\'=SUM(A1)"'));
});

const withModel = fn => { const m = createVirtualGridModel(THREE); try { fn(m); } finally { m.dispose(); } };
test('3D model has all 9 resistor assemblies, 3 cluster anchors, and two bus connections per load', () => withModel(m => {
  assert.equal(m.loads.size, 9); assert.equal(m.anchors.size, 12);
  const connections = []; m.root.traverse(object => { if (object.userData.terminal) connections.push(object); });
  for (const load of VIRTUAL_LOADS) assert.deepEqual(connections.filter(c => c.userData.loadId === load.id).map(c => c.userData.terminal).sort(), ['positive', 'return']);
  assert.ok(m.pickables.every(object => VIRTUAL_LOADS.some(load => load.id === object.userData.loadId)));
}));
test('heat colours and selection update only the matching load without creating meshes', () => withModel(m => {
  const r = calculateVirtualGrid(createVirtualGrid()); const count = m.pickables.length;
  m.setState(r, 'B2');
  for (const load of r.loads) assert.equal('#' + m.loads.get(load.id).heatMaterial.color.getHexString(), load.color);
  assert.deepEqual([...m.loads].filter(([, v]) => v.outline.visible).map(([id]) => id), ['B2']);
  m.setState(calculateVirtualGrid(applyVirtualPreset(createVirtualGrid(), 'off')), 'C3');
  assert.equal(m.loads.get('A1').heatMaterial.color.getHexString(), '64748b'); assert.equal(m.pickables.length, count);
}));
test('top-view ray picking identifies each resistor and all geometry remains finite', () => withModel(m => {
  m.root.updateMatrixWorld(true);
  for (const [id, load] of m.loads) {
    const p = new THREE.Vector3(); load.resistor.getWorldPosition(p);
    const ray = new THREE.Raycaster(new THREE.Vector3(p.x, 10, p.z), new THREE.Vector3(0, -1, 0));
    assert.equal(ray.intersectObjects(m.pickables, false)[0].object.userData.loadId, id);
  }
  m.root.traverse(o => { if (o.geometry) assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite)); });
}));
test('shared and per-load GPU resources are released exactly once', () => {
  const m = createVirtualGridModel(THREE), resources = new Set();
  m.root.traverse(o => { if (o.geometry) resources.add(o.geometry); if (o.material) resources.add(o.material); });
  const counts = new Map(); for (const resource of resources) resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) || 0) + 1));
  m.dispose(); m.dispose(); assert.equal(counts.size, resources.size); assert.ok([...counts.values()].every(n => n === 1));
});
