import test from 'node:test';
import assert from 'node:assert/strict';
import {previewPvScenario, syntheticPvCurve, previewDispatch, PREVIEW_SOURCES} from '../src/lib/analytics-preview.js';

const close = (value, expected, tolerance = 1e-8) => assert.ok(Math.abs(value - expected) <= tolerance, `${value} != ${expected}`);

test('uniform-light synthetic example reproduces guide figure 7 values', () => {
  const result = previewPvScenario('normal'), m = result.metrics;
  assert.equal(Number(m.pmax.toFixed(1)), 107);
  assert.equal(Number(m.vmp.toFixed(1)), 17.4);
  assert.equal(Number(m.imp.toFixed(2)), 6.17);
  assert.equal(Number(m.fillFactor.toFixed(1)), 71.5);
  assert.equal(m.voc, 22); assert.equal(m.isc, 6.8);
  assert.equal(result.lossPercent, 0); assert.deepEqual(result.reference, result.points);
  assert.equal(result.synthetic, true); assert.equal(result.modelTrained, false);
});
test('all three curves retain endpoints, finite nonnegative measurements and an actual sampled MPP', () => {
  for (const key of ['normal', 'shade', 'hot']) {
    const {points, metrics: m} = previewPvScenario(key);
    assert.equal(points.length, 181); assert.equal(points[0].voltage, 0);
    assert.equal(points.at(-1).current, 0); assert.equal(points.at(-1).voltage, m.voc);
    for (const p of points) {
      assert.ok(Object.values(p).every(v => Number.isFinite(v) && v >= 0));
      close(p.power, p.voltage * p.current);
      assert.ok(p.power <= m.pmax);
    }
    assert.ok(points.some(p => p.voltage === m.vmp && p.current === m.imp && p.power === m.pmax));
    close(m.fillFactor, m.pmax / (m.voc * m.isc) * 100);
    assert.ok(m.fillFactor > 0 && m.fillFactor < 100);
  }
});
test('shade reduces Pmax and hot-panel scenario lowers Vmp against the common reference', () => {
  const normal = previewPvScenario('normal'), shade = previewPvScenario('shade'), hot = previewPvScenario('hot');
  assert.ok(shade.metrics.pmax < hot.metrics.pmax && hot.metrics.pmax < normal.metrics.pmax);
  close(shade.lossPercent, 54.856779386954656); close(hot.lossPercent, 10.060160427807485);
  assert.ok(hot.metrics.vmp < normal.metrics.vmp);
  assert.equal(shade.scenario.irradiance, 650); assert.equal(hot.scenario.temperature, 55);
  assert.deepEqual(shade.reference, normal.points); assert.deepEqual(hot.reference, normal.points);
});
test('changing synthetic scenario does not mutate reference data or later calls', () => {
  const first = previewPvScenario('normal'); first.points[0].current = 999;
  assert.equal(previewPvScenario('normal').metrics.isc, 6.8);
  assert.equal(syntheticPvCurve('shade').length, 181);
  for (const key of ['missing', '__proto__', 'constructor']) assert.throws(() => syntheticPvCurve(key));
});
test('180 W renewable preview matches guide figures 9 and 10', () => {
  const result = previewDispatch();
  assert.deepEqual(result.sources.map(s => s.baseline), [60, 25, 45, 40]);
  assert.deepEqual(result.sources.map(s => s.proposal), [100, 0, 80, 0]);
  assert.equal(result.baselineSupplied, 170); assert.equal(result.baselineDeficit, 10);
  assert.equal(result.supplied, 180); assert.equal(result.deficit, 0); assert.equal(result.renewableShare, 100);
  assert.deepEqual(result.sources.map(s => s.direction), ['Naikkan kontribusi', 'Kurangi kontribusi', 'Naikkan kontribusi', 'Kurangi kontribusi']);
  assert.equal(result.synthetic, true); assert.equal(result.planningOnly, true); assert.equal(result.modelTrained, false);
});
test('reserve objective prioritizes hydro and preserves the entire example battery', () => {
  assert.deepEqual(previewDispatch(60, 'reserve').sources.map(s => s.proposal), [0, 0, 60, 0]);
  const result = previewDispatch(280, 'reserve');
  assert.equal(result.sources[3].proposal, 0); assert.equal(result.supplied, 225); assert.equal(result.deficit, 55);
  assert.equal(result.soc, 72); // Descriptive scenario only, no energy/SOC integration.
});
test('balanced objective uses equal capacity utilization rather than equal watts', () => {
  const result = previewDispatch(180, 'balanced');
  assert.deepEqual(result.sources.map(s => s.proposal), [80, 36, 64, 0]);
  for (const source of result.sources.slice(0, 3)) close(source.proposal / source.cap, .8);
  assert.equal(result.deficit, 0);
});
test('upper load preserves deficits and uses batteries only after renewable caps', () => {
  for (const objective of ['renewable', 'balanced']) {
    const result = previewDispatch(280, objective);
    assert.deepEqual(result.sources.map(s => s.proposal), [100, 45, 80, 40]);
    assert.equal(result.supplied, 265); assert.equal(result.deficit, 15);
    close(result.renewableShare, 225 / 265 * 100);
  }
  assert.equal(previewDispatch(225).sources[3].proposal, 0);
  assert.equal(previewDispatch(230).sources[3].proposal, 5);
});
test('all objectives conserve power and respect source and load limits across the whole slider range', () => {
  for (const objective of ['renewable', 'reserve', 'balanced']) for (let demand = 60; demand <= 280; demand++) {
    const r = previewDispatch(demand, objective);
    close(r.supplied + r.deficit, demand); close(r.baselineSupplied + r.baselineDeficit, demand);
    for (const source of r.sources) {
      assert.ok(source.baseline >= 0 && source.baseline <= source.cap);
      assert.ok(source.proposal >= 0 && source.proposal <= source.cap);
    }
    close(r.sources.reduce((sum, s) => sum + s.proposal, 0), r.supplied);
    assert.ok(r.supplied <= demand + 1e-8);
    if (objective === 'reserve') assert.equal(r.sources[3].proposal, 0);
  }
  assert.deepEqual(PREVIEW_SOURCES.map(s => s.cap), [100, 45, 80, 40]);
});
test('invalid demand and optimization objectives are rejected rather than silently coerced', () => {
  for (const value of [null, '', '180', NaN, Infinity, -1, 59.9, 280.1]) assert.throws(() => previewDispatch(value));
  for (const objective of ['unknown', '__proto__', 'constructor']) assert.throws(() => previewDispatch(180, objective));
});
