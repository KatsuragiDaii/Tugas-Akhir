import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRequire } from 'node:module';
import { GENERATOR_NODES, readGeneratorGrid, captureClusterMeasurement, generatorMeasurementsCsv, measurementColor } from '../src/lib/generator-grid.js';
import { createGeneratorGridModel } from '../src/components/smartgrid/generator-grid-model.js';
const require = createRequire(import.meta.url);
const { decodeRegisters } = require('../../API/services/smartgrid/protocol.js');

function state() {
  return { schemaVersion: 2, serverTime: 100000, clusters: ['A', 'B', 'C'].map((id, n) => ({
    id, configured: true, connected: true, online: true, ageMs: 100, limits: { staleAfterMs: 8000 },
    snapshot: { targetVoltage: 24, receivedAt: 99900, sequence: n + 1,
      sources: [{ id: 0, status: 1, vout: 10 + n, iout: 0.25 + n }, { id: 1, status: 1, vout: 12 + n, iout: 1.25 + n }, { id: 2, status: 1, vout: 14 + n, iout: 2.25 + n }] },
  })) };
}
test('nine generator identities map source IDs and ESP32 registers within the correct cluster', () => {
  const result = readGeneratorGrid(state());
  assert.equal(new Set(GENERATOR_NODES.map(n => n.id)).size, 9);
  for (const cluster of result.clusters) {
    assert.deepEqual(cluster.nodes.map(n => [n.name, n.sourceId]), [['PLTS', 1], ['PLTMH', 0], ['PLTB', 2]]);
    assert.deepEqual(cluster.nodes.map(n => [n.registers.vout, n.registers.iout]), [[40016, 40017], [40006, 40007], [40026, 40027]]);
  }
  assert.deepEqual(result.clusters.map(c => c.nodes[0].vout), [12, 13, 14]);
  assert.deepEqual(result.clusters.map(c => c.nodes[0].iout), [1.25, 2.25, 3.25]);
  assert.ok(result.nodes.every(n => !Object.hasOwn(n, 'resistance') && !Object.hasOwn(n, 'power')));
});
test('backend raw registers reach the correct displayed voltage/current without recalculation', () => {
  const s = state(), registers = Array(34).fill(0); registers[2] = 99; registers[3] = 99;
  for (const [offset, v, i] of [[4, 1198, 1001], [14, 1825, 2222], [24, 2375, 3033]]) {
    registers[offset + 1] = v; registers[offset + 2] = i; registers[offset + 4] = 1;
  }
  Object.assign(s.clusters[1].snapshot, decodeRegisters({ registers }));
  const nodes = readGeneratorGrid(s).clusters[1].nodes;
  assert.deepEqual(nodes.map(n => [n.vout, n.iout]), [[18.25, 2.222], [11.98, 1.001], [23.75, 3.033]]);
});
test('setpoint changes never synthesize Vout or Iout and one cluster never changes another', () => {
  const s = state(), before = readGeneratorGrid(s);
  s.clusters[1].snapshot.targetVoltage = 5; s.clusters[1].snapshot.sources[0].vout = 22.5;
  const after = readGeneratorGrid(s);
  assert.deepEqual(after.clusters[0].nodes, before.clusters[0].nodes);
  assert.deepEqual(after.clusters[2].nodes, before.clusters[2].nodes);
  assert.equal(after.clusters[1].nodes[1].vout, 22.5); assert.equal(after.clusters[1].nodes[1].iout, 1.25);
});
test('offline/stale/malformed state masks only that cluster and never substitutes zeros', () => {
  for (const patch of [{ configured: false }, { connected: false }, { online: false }, { ageMs: 8000 }, { telemetryError: 'bad' }]) {
    const s = state(); Object.assign(s.clusters[1], patch); const r = readGeneratorGrid(s);
    assert.ok(r.clusters[1].nodes.every(n => n.vout === null && n.iout === null && n.heatColor === '#64748b'));
    assert.ok(r.clusters[0].nodes.every(n => n.available)); assert.ok(r.clusters[2].nodes.every(n => n.available));
    assert.throws(() => captureClusterMeasurement(s, 'B', 0, '', 'Unavailable'));
  }
  assert.ok(readGeneratorGrid(state(), 7900).nodes.every(n => !n.available));
  assert.ok(readGeneratorGrid(state(), 0, 'API error').nodes.every(n => !n.available));
  assert.ok(readGeneratorGrid({ snapshot: state().clusters[0].snapshot }).nodes.every(n => !n.available));
});
test('true zeros, OFF and FAULT remain actual readings while invalid/duplicate sources are unknown', () => {
  for (const status of [0, 1, 2]) {
    const s = state(); Object.assign(s.clusters[0].snapshot.sources[1], { status, vout: 0, iout: 0 });
    const node = readGeneratorGrid(s).nodes[0]; assert.equal(node.vout, 0); assert.equal(node.iout, 0); assert.equal(node.status, status);
  }
  for (const value of [null, undefined, '12', NaN, Infinity, -1, 655.36]) {
    const s = state(); s.clusters[0].snapshot.sources[1].vout = value; assert.equal(readGeneratorGrid(s).nodes[0].available, false);
  }
  const s = state(); s.clusters[0].snapshot.sources.push({ ...s.clusters[0].snapshot.sources[1] });
  assert.equal(readGeneratorGrid(s).nodes[0].available, false);
});
test('voltage and current heat scales do not clamp or alter sensor readings', () => {
  const s = state(); s.clusters[0].snapshot.sources[1].vout = 30;
  const v = readGeneratorGrid(s); assert.equal(v.maximum, 24); assert.equal(v.nodes[0].vout, 30); assert.equal(v.nodes[0].heatColor, '#ef4444');
  const i = readGeneratorGrid(s, 0, '', 'iout'); assert.equal(i.maximum, 4.25); assert.equal(i.unit, 'A');
  assert.equal(measurementColor(0, 24), '#2563eb'); assert.equal(measurementColor(24, 24), '#ef4444');
  assert.equal(measurementColor(null, 24), '#64748b'); assert.throws(() => readGeneratorGrid(s, 0, '', 'power'));
});
test('measurement capture freezes only the selected ESP32 readings and CSV contains V/A provenance', () => {
  const s = state(), record = captureClusterMeasurement(s, 'B', 0, '', '=unsafe,"name"', 100100);
  s.clusters[1].snapshot.sources[1].iout = 20;
  assert.equal(record.sources[0].iout, 2.25); assert.equal(record.cluster, 'B'); assert.equal(record.receivedAt, 99900);
  const csv = generatorMeasurementsCsv([record]); assert.equal(csv.split('\r\n').length, 4);
  assert.ok(csv.includes('"Vout_V","Iout_A"')); assert.ok(csv.includes('"\'=unsafe,""name"""'));
  assert.equal(/resistan|ohm|daya|power/i.test(csv), false);
});
test('3D model has nine distinct generator assemblies with valid geometry and working picks', () => {
  const model = createGeneratorGridModel(THREE);
  try {
    assert.equal(model.generators.size, 9); assert.equal(model.anchors.size, 12); model.root.updateMatrixWorld(true);
    for (const node of GENERATOR_NODES) {
      const generator = model.generators.get(node.id); assert.equal(generator.kind, node.key);
      const point = new THREE.Vector3(); generator.plate.getWorldPosition(point);
      const ray = new THREE.Raycaster(new THREE.Vector3(point.x, 10, point.z), new THREE.Vector3(0, -1, 0));
      assert.equal(ray.intersectObjects(model.pickables, false)[0].object.userData.generatorId, node.id);
    }
    model.root.traverse(object => { if (object.geometry) assert.ok([...object.geometry.attributes.position.array].every(Number.isFinite)); });
    const count = model.pickables.length; model.setState(readGeneratorGrid(state()), 'B-plts');
    assert.deepEqual([...model.generators].filter(([, g]) => g.outline.visible).map(([id]) => id), ['B-plts']);
    model.setState(readGeneratorGrid(state(), 0, 'offline'), 'C-pltb');
    assert.ok([...model.generators.values()].every(g => g.heatMaterial.color.getHexString() === '64748b')); assert.equal(model.pickables.length, count);
  } finally { model.dispose(); }
});
test('3D resource disposal releases every shared or individual resource once', () => {
  const model = createGeneratorGridModel(THREE), resources = new Set(), counts = new Map();
  model.root.traverse(object => { if (object.geometry) resources.add(object.geometry); if (object.material) resources.add(object.material); });
  for (const resource of resources) resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) || 0) + 1));
  model.dispose(); model.dispose(); assert.equal(counts.size, resources.size); assert.ok([...counts.values()].every(count => count === 1));
});
