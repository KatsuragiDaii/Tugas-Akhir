const test = require('node:test');
const assert = require('node:assert/strict');
const { readClusterConfig, createClusterService } = require('../services/smartgrid/clusters');
const { LIMITS } = require('../services/smartgrid/protocol');

const env = () => Object.fromEntries(['A', 'B', 'C'].flatMap(id => [[`SMARTGRID_${id}_TELEMETRY_TOPIC`, `test/${id}/data`], [`SMARTGRID_${id}_COMMAND_TOPIC`, `test/${id}/command`]]));
const packet = (target = 12, vout = 11, current = 0.75) => {
  const registers = Array(34).fill(0); registers[0] = target * 100; registers[2] = 99; registers[3] = 99;
  for (const n of [4, 14, 24]) { registers[n + 1] = Math.round(vout * 100); registers[n + 2] = Math.round(current * 1000); registers[n + 4] = 1; }
  return { registers };
};
function fixture(overrides = {}) {
  let time = 10000, id = 0;
  const config = readClusterConfig(env()), writes = [];
  const service = createClusterService({ config, now: () => time, makeId: () => `command-${++id}`, publish: async (topic, payload) => writes.push({ topic, payload }), ...overrides });
  service.setConnected(true);
  return { service, config, writes, advance: ms => { time += ms; }, cluster: id => service.state().clusters.find(c => c.id === id) };
}
test('three independent topic pairs and legacy configuration only applies to A', () => {
  const config = readClusterConfig(env()); assert.deepEqual(config.clusters.map(c => c.id), ['A', 'B', 'C']); assert.equal(config.telemetryTopics.length, 3);
  const migrated = readClusterConfig({ SMARTGRID_TELEMETRY_TOPIC: 'old/data', SMARTGRID_COMMAND_TOPIC: 'old/command' });
  assert.deepEqual(migrated.clusters.map(c => c.configured), [true, false, false]); assert.equal(migrated.clusters[0].telemetryTopic, 'old/data');
  const partial = readClusterConfig({ SMARTGRID_A_TELEMETRY_TOPIC: 'new/data', SMARTGRID_TELEMETRY_TOPIC: 'old/data', SMARTGRID_COMMAND_TOPIC: 'old/command' });
  assert.equal(partial.clusters[0].configured, true, 'telemetry alone enables monitoring');
  assert.equal(partial.clusters[0].commandConfigured, false, 'never borrow an old command topic');
});
test('every telemetry/command collision disables involved clusters, preserving unrelated cluster', () => {
  for (const key of ['SMARTGRID_B_TELEMETRY_TOPIC', 'SMARTGRID_B_COMMAND_TOPIC']) {
    const settings = env(); settings[key] = settings.SMARTGRID_A_COMMAND_TOPIC;
    const config = readClusterConfig(settings);
    assert.deepEqual(config.clusters.map(c => c.configured), [false, false, true]);
    assert.deepEqual(config.telemetryTopics, ['test/C/data']);
  }
  const settings = env(); settings.SMARTGRID_C_TELEMETRY_TOPIC = 'test/+/data';
  assert.equal(readClusterConfig(settings).clusters[2].configured, false);
});
test('34-register packets are routed by exact topic, with distinct Vout/Iout per ESP32', () => {
  const f = fixture();
  for (const [i, id] of ['A', 'B', 'C'].entries()) f.service.receive(`test/${id}/data`, packet(12, 10 + i * 5, 0.5 + i));
  assert.equal(f.service.state().schemaVersion, 2);
  assert.deepEqual(f.service.state().clusters.map(c => c.snapshot.sources[0].vout), [10, 15, 20]);
  assert.deepEqual(f.service.state().clusters.map(c => c.snapshot.sources[1].iout), [0.5, 1.5, 2.5]);
  assert.equal(f.service.receive('test/D/data', packet(24)), false);
});
test('stale, malformed and retained packets cannot borrow the health of another ESP32', () => {
  const f = fixture(); f.service.receive('test/A/data', packet()); f.advance(LIMITS.staleAfterMs);
  f.service.receive('test/B/data', packet());
  assert.equal(f.cluster('A').online, false); assert.equal(f.cluster('B').online, true); assert.equal(f.cluster('C').online, false);
  f.service.receive('test/C/data', packet(), { retained: true }); assert.equal(f.cluster('C').online, false);
  f.service.receive('test/B/data', null); assert.equal(f.cluster('B').online, false); assert.ok(f.cluster('B').telemetryError);
  f.service.receive('test/A/data', packet()); assert.equal(f.cluster('A').online, true); assert.equal(f.cluster('B').online, false);
});
test('target B writes only B; a matching C packet cannot acknowledge it', async () => {
  const f = fixture(); for (const id of ['A', 'B', 'C']) f.service.receive(`test/${id}/data`, packet());
  await f.service.send('B', 'target', 24);
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].topic, 'test/B/command');
  assert.equal(f.writes[0].payload.address, 0); assert.equal(f.writes[0].payload.value, 2400);
  f.service.receive('test/C/data', packet(24)); assert.equal(f.cluster('B').command.status, 'waiting');
  f.service.receive('test/B/data', packet(24, 11.25)); assert.equal(f.cluster('B').command.status, 'confirmed');
  assert.equal(f.cluster('B').snapshot.sources[0].vout, 11.25); assert.equal(f.cluster('A').snapshot.targetVoltage, 12);
});
test('pending commands, timeout and reset source ID zero are independent per cluster', async () => {
  const f = fixture(); for (const id of ['A', 'B', 'C']) f.service.receive(`test/${id}/data`, packet());
  await f.service.send('A', 'target', 24); await f.service.send('B', 'target', 20);
  await assert.rejects(f.service.send('A', 'target', 15), e => e.status === 409);
  const fault = packet(); fault.registers[8] = 2; f.service.receive('test/C/data', fault);
  await f.service.send('C', 'reset', 0); assert.equal(f.writes[2].topic, 'test/C/command');
  assert.equal(f.writes[2].payload.address, 1); assert.equal(f.writes[2].payload.value, 0);
  assert.equal(new Set(f.writes.map(w => w.payload.requestId)).size, 3);
  f.advance(10000); assert.equal(f.cluster('A').command.status, 'timeout'); assert.equal(f.writes.length, 3);
});
test('missing, invalid, unconfigured and offline cluster IDs never reach another device', async () => {
  const f = fixture(); f.service.receive('test/A/data', packet());
  for (const id of [undefined, null, '', 'a', 'D', 0]) await assert.rejects(f.service.send(id, 'target', 24), e => e.status === 400);
  await assert.rejects(f.service.send('B', 'target', 24), e => e.status === 503);
  const blank = fixture({ config: readClusterConfig({}) }); await assert.rejects(blank.service.send('A', 'target', 24), e => e.status === 503);
  assert.equal(f.writes.length, 0); assert.equal(blank.writes.length, 0);
});
test('broker reconnect requires a new nonretained packet separately for each ESP32', () => {
  const f = fixture(); for (const id of ['A', 'B', 'C']) f.service.receive(`test/${id}/data`, packet());
  f.service.setConnected(false); f.service.setConnected(true);
  f.service.receive('test/B/data', packet());
  assert.deepEqual(f.service.state().clusters.map(c => c.online), [false, true, false]);
});
