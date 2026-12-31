const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeRegisters, encodeTarget, encodeReset, readConfig, LIMITS } = require('../services/smartgrid/protocol');
const { createSmartGridService } = require('../services/smartgrid/service');
const { readClusterConfig, createClusterService } = require('../services/smartgrid/clusters');
const { publishOnce } = require('../services/smartgrid/publish');
const { createSmartGridAuth } = require('../middleware/smartgrid-auth');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

function packet() {
  return { registers: [1200, 99, 99, 99,
    1801, 1198, 1001, 9001, 1, 21, 32, 43, 2501, 3001,
    2102, 1199, 2002, 9102, 1, 54, 65, 76, 2502, 3002,
    1503, 1200, 3003, 9203, 1, 87, 98, 109, 2503, 3003] };
}
function fixture(options = {}) {
  let time = 100000;
  const messages = [];
  const service = createSmartGridService({
    config: { configured: true, commandTopic: 'test/command' }, now: () => time,
    makeId: () => `test-${time}`, publish: async (topic, message) => { messages.push({ topic, message }); }, ...options,
  });
  service.setConnected(true);
  service.receive(packet());
  return { service, messages, advance: ms => { time += ms; } };
}
test('all 34 registers: source order, scaling, zeroes and calculated output power', () => {
  const d = decodeRegisters(packet());
  assert.equal(d.targetVoltage, 12);
  assert.deepEqual(d.sources.map(s => [s.id, s.key, s.offset]), [[0, 'pltmh', 4], [1, 'plts', 14], [2, 'pltb', 24]]);
  assert.deepEqual(d.sources[0], { id: 0, key: 'pltmh', name: 'PLTMH', offset: 4, vin: 18.01, vout: 11.98, iout: 1.001,
    power: 11.98 * 1.001, efficiency: 90.01, status: 1, kp: 2.1, ki: 3.2, kd: 4.3, ovp: 25.01, ocp: 3.001 });
  assert.equal(d.sources[1].kp, 5.4); assert.equal(d.sources[1].ocp, 3.002);
  assert.equal(d.sources[2].vin, 15.03); assert.equal(d.sources[2].kd, 10.9); assert.equal(d.sources[2].ocp, 3.003);
  const zero = packet(); zero.registers.fill(0);
  const z = decodeRegisters(zero); assert.equal(z.sources[0].power, 0); assert.equal(z.overloadSource, 0); assert.equal(z.suggestedDonor, 0);
});
test('partial, sparse, nonnumeric and out-of-range registers are rejected', () => {
  for (const r of [[], Array(34), Array(33).fill(0), Array(35).fill(0)]) assert.throws(() => decodeRegisters({ registers: r }));
  for (const value of ['1200', null, NaN, Infinity, -1, 65536, 1.5, true]) {
    const p = packet(); p.registers[0] = value; assert.throws(() => decodeRegisters(p));
  }
  assert.throws(() => decodeRegisters(null));
  const hole = packet(); delete hole.registers[5]; assert.throws(() => decodeRegisters(hole));
});
test('OFF/ONLINE/FAULT and overload/donor sentinel codes are exact', () => {
  for (const donor of [0, 1, 2, 88, 99]) { const p = packet(); p.registers[3] = donor; assert.equal(decodeRegisters(p).suggestedDonor, donor); }
  for (const index of [2, 3, 8, 18, 28]) { const p = packet(); p.registers[index] = 7; assert.throws(() => decodeRegisters(p)); }
});
test('target writes only address 0, scales 24V to 2400 and preserves hundredths', () => {
  assert.deepEqual(encodeTarget(24), { address: 0, value: 2400 });
  assert.deepEqual(encodeTarget(5), { address: 0, value: 500 });
  assert.equal(encodeTarget(12.34).value, 1234);
  for (const n of [24.01, 4.99, 0, -1, NaN, Infinity, true, null, '24', 12.345]) assert.throws(() => encodeTarget(n));
});
test('reset PLTMH ID zero is a real command at address 1', () => {
  for (const id of [0, 1, 2]) assert.deepEqual(encodeReset(id), { address: 1, value: id });
  for (const id of [99, 88, -1, '0', null, false]) assert.throws(() => encodeReset(id));
});
test('MQTT monitoring requires an exact telemetry topic; control needs a separate command topic', () => {
  assert.equal(readConfig({}).configured, false);
  assert.equal(readConfig({ SMARTGRID_TELEMETRY_TOPIC: 'a', SMARTGRID_COMMAND_TOPIC: 'a' }).configured, false);
  for (const topic of ['a/+', 'a/#', '\u0000']) assert.equal(readConfig({ SMARTGRID_TELEMETRY_TOPIC: topic, SMARTGRID_COMMAND_TOPIC: 'b' }).configured, false);
  assert.equal(readConfig({ SMARTGRID_TELEMETRY_TOPIC: ' data/registers ', SMARTGRID_COMMAND_TOPIC: 'command/write' }).configured, true);
  const readOnly = readConfig({ SMARTGRID_TELEMETRY_TOPIC: 'data/registers' });
  assert.equal(readOnly.configured, true); assert.equal(readOnly.commandConfigured, false);
});
test('unconfigured, disconnected, stale, and malformed telemetry cannot enable a command', async () => {
  const a = fixture({ config: { configured: false } });
  await assert.rejects(a.service.send('target', 24), e => e.status === 503);
  const b = fixture(); b.service.setConnected(false);
  await assert.rejects(b.service.send('target', 24), e => e.status === 503);
  const c = fixture(); c.advance(LIMITS.staleAfterMs);
  assert.equal(c.service.state().online, false);
  await assert.rejects(c.service.send('target', 24), e => e.status === 503);
  const d = fixture(); assert.equal(d.service.receive({ registers: [] }), false);
  await assert.rejects(d.service.send('target', 24), e => e.status === 503);
  assert.equal(d.service.state().snapshot.targetVoltage, 12);
  assert.equal(d.service.state().online, false, 'invalid packets cannot present a live connection');
  assert.equal(d.service.receive(packet()), true);
  assert.equal(d.service.state().telemetryError, null);
});
test('reconnection and retained packets cannot refresh hardware status', () => {
  const { service } = fixture(); service.setConnected(false); service.setConnected(true);
  assert.equal(service.state().online, false);
  assert.equal(service.receive(packet(), { retained: true }), false);
  assert.equal(service.state().online, false);
  service.receive(packet()); assert.equal(service.state().online, true);
});
test('publish is not confirmation and no telemetry values are changed optimistically', async () => {
  const { service, messages } = fixture();
  const state = await service.send('target', 24);
  assert.equal(state.command.status, 'waiting'); assert.equal(state.snapshot.targetVoltage, 12);
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0], { topic: 'test/command', message: { version: 1, requestId: 'test-100000',
    command: 'write_single_register', address: 0, value: 2400, issuedAt: 100000, expiresAt: 110000 } });
  assert.equal(service.state().command.status, 'waiting');
  const p = packet(); p.registers[5] = 2400; service.receive(p);
  assert.equal(service.state().command.status, 'waiting', 'Vout reaching 24 is not a setpoint readback');
  p.registers[0] = 2400; p.registers[5] = 1100; service.receive(p);
  assert.equal(service.state().command.status, 'confirmed');
  assert.equal(service.state().snapshot.sources[0].vout, 11, 'confirmed setpoint does not claim voltage was reached');
});
test('concurrent target/reset requests are locked until the prior readback or timeout', async () => {
  let release;
  const { service } = fixture({ publish: () => new Promise(resolve => { release = resolve; }) });
  const send = service.send('target', 24);
  await assert.rejects(service.send('target', 20), e => e.status === 409);
  await assert.rejects(service.send('reset', 0), e => e.status === 409);
  release(); await send;
});
test('a fast telemetry readback during publish is recognized after transmission', async () => {
  let release;
  const { service } = fixture({ publish: () => new Promise(resolve => { release = resolve; }) });
  const send = service.send('target', 24);
  const p = packet(); p.registers[0] = 2400; service.receive(p);
  assert.equal(service.state().command.status, 'publishing');
  release(); await send; assert.equal(service.state().command.status, 'confirmed');
});
test('only a newer live packet confirms, retained target echo is ignored', async () => {
  const { service } = fixture(); await service.send('target', 24);
  const p = packet(); p.registers[0] = 2400; service.receive(p, { retained: true });
  assert.equal(service.state().command.status, 'waiting');
});
test('timeout does not retry or accept a late readback as confirmation', async () => {
  const { service, advance, messages } = fixture(); await service.send('target', 24);
  advance(10000); assert.equal(service.state().command.status, 'timeout');
  const p = packet(); p.registers[0] = 2400; service.receive(p);
  assert.equal(service.state().command.status, 'timeout'); assert.equal(messages.length, 1);
  assert.equal(service.state().snapshot.targetVoltage, 24);
});
test('reset is gated by FAULT; register 40002 echo alone cannot confirm a reset', async () => {
  const { service, messages } = fixture();
  await assert.rejects(service.send('reset', 0), e => e.status === 409);
  const p = packet(); p.registers[8] = 2; service.receive(p);
  await service.send('reset', 0);
  assert.equal(messages[0].message.value, 0); assert.equal(messages[0].message.address, 1);
  p.registers[1] = 0; service.receive(p);
  assert.equal(service.state().command.status, 'waiting');
  p.registers[8] = 0; service.receive(p);
  assert.equal(service.state().command.status, 'confirmed');
});
test('invalid and unchanged setpoints do not reach the publisher', async () => {
  const { service, messages } = fixture();
  await assert.rejects(service.send('target', 25), e => e.status === 400);
  await assert.rejects(service.send('target', 12), e => e.status === 409);
  await assert.rejects(service.send('arbitrary', 4), e => e.status === 400);
  assert.equal(messages.length, 0);
});
test('failed MQTT transmission is visible and never silently retried', async () => {
  let count = 0;
  const { service } = fixture({ publish: async () => { count++; throw new Error('offline'); } });
  await assert.rejects(service.send('target', 24), e => e.status === 503);
  assert.equal(service.state().command.status, 'failed'); assert.equal(count, 1);
});
test('publisher requires connection, retain false, QoS zero, and actual callback', async () => {
  await assert.rejects(publishOnce(null, 'topic', {}));
  let callback;
  const work = publishOnce({ connected: true, publish(topic, payload, options, cb) {
    assert.equal(topic, 'cmd'); assert.deepEqual(JSON.parse(payload), { address: 1, value: 0 });
    assert.deepEqual(options, { qos: 0, retain: false }); callback = cb;
  } }, 'cmd', { address: 1, value: 0 });
  callback(); await work;
  await assert.rejects(publishOnce({ connected: true, publish(_t, _p, _o, cb) { cb(new Error('fail')); } }, 'cmd', {}));
  await assert.rejects(publishOnce({ connected: true, publish() {} }, 'cmd', {}, 5));
});
test('authorization trusts signed roles, not a body role, and never logs the token', () => {
  function run(header, user, error, body = {}) {
    let result = null, next = false, passedToken;
    const middleware = createSmartGridAuth((token, cb) => { passedToken = token; cb(error, user); });
    const res = { status(n) { result = n; return this; }, json() {} };
    middleware({ headers: { authorization: header }, body }, res, () => { next = true; });
    return { result, next, passedToken };
  }
  for (const role of ['root', 'admin', 'dosen', 'asisten']) assert.equal(run('Bearer signed', { id: 1, role }).next, true);
  assert.equal(run('raw-token', { id: 1, role: 'dosen' }).passedToken, 'raw-token');
  assert.equal(run('', { id: 1, role: 'admin' }).result, 401);
  assert.equal(run('signed', { id: 1, role: 'praktikan' }, null, { role: 'admin' }).result, 403);
  assert.equal(run('signed', { id: 1, role: 'admin' }, new Error('bad')).result, 401);
});

test('MQTT adapter routes exact Smart Grid topics, preserves legacy packets and invalidates reconnect state', async () => {
  const client = new EventEmitter(); client.connected = true;
  const subscriptions = [], writes = [], legacy = [];
  client.subscribe = (topics, callback) => { subscriptions.push([...topics]); callback(); };
  client.publish = (topic, payload, options, callback) => { writes.push({ topic, payload: JSON.parse(payload), options: { ...options } }); callback(); };
  const config = readClusterConfig({ SMARTGRID_TELEMETRY_TOPIC: 'qa/grid/registers', SMARTGRID_COMMAND_TOPIC: 'qa/grid/write' });
  let context;
  const service = createClusterService({ config, publish: (topic, message) => context.module.exports.publishSmartGrid(topic, message) });
  context = { module: { exports: {} }, console: { log() {}, warn() {} }, require(name) {
    if (name === 'mqtt') return { connect(_url, options) { assert.equal(options.queueQoSZero, false); return client; } };
    if (name === '../smartgrid/runtime') return { config, service };
    if (name === './mqtt-config') return require('../services/realtime/mqtt-config');
        if (name === '../smartgrid/publish') return { publishOnce };
    throw new Error(`Unexpected module ${name}`);
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../services/realtime/mqtt.service'), 'utf8'), context);
  await context.module.exports('mqtt://test', ['data/telu/pltb/+'], (...args) => legacy.push(args));
  client.emit('connect');
  assert.ok(subscriptions[0].includes(config.clusters[0].telemetryTopic));
  client.emit('message', config.clusters[0].telemetryTopic, Buffer.from(JSON.stringify(packet())), { retain: true });
  assert.equal(service.state().clusters[0].online, false);
  client.emit('message', config.clusters[0].telemetryTopic, Buffer.from(JSON.stringify(packet())), { retain: false });
  assert.equal(service.state().clusters[0].online, true); assert.equal(legacy.length, 0);
  client.emit('message', config.clusters[0].telemetryTopic, Buffer.from('{broken'), { retain: false });
  assert.equal(service.state().clusters[0].online, false);
  assert.equal(legacy.length, 0);
  client.emit('message', config.clusters[0].telemetryTopic, Buffer.from(JSON.stringify(packet())), { retain: false });
  await service.send('A', 'target', 24);
  assert.equal(writes[0].topic, config.clusters[0].commandTopic); assert.equal(writes[0].payload.value, 2400);
  assert.deepEqual(writes[0].options, { qos: 0, retain: false });
  client.emit('message', 'data/telu/pltb/device', Buffer.from('{"VOLTAGE":1200}'));
  assert.equal(legacy.length, 1); assert.equal(legacy[0][1], 'pltb');
  client.emit('offline'); assert.equal(service.state().clusters[0].online, false);
  client.emit('connect'); assert.equal(service.state().clusters[0].online, false);
  assert.equal(client.listenerCount('message'), 1);
});

test('HTTP adapter allows student telemetry while keeping physical writes staff-only', async () => {
  const handlers = {}, middleware = [], sends = [];
  const router = { use: fn => middleware.push(fn), get: (path, fn) => { handlers[`GET ${path}`] = fn; }, post: (path, fn) => { handlers[`POST ${path}`] = fn; } };
  const service = { state: () => ({ online: false }), send: async (kind, value) => { sends.push([kind, value]); return { command: { status: 'waiting' } }; } };
  const context = { module: { exports: {} }, process: { env: { SECRET_KEY: 'test-only' } }, require(name) {
    if (name === 'express') return { Router: () => router };
    if (name === 'jsonwebtoken') return { verify: (token, _key, cb) => cb(null, { id: 1, role: token }) };
    if (name === '../middleware/smartgrid-auth') return { createSmartGridAuth };
    if (name === '../services/smartgrid/hmi-log') return { start() {}, page(req,res){res.json({rows:[]})} };
    if (name === '../services/smartgrid/runtime') return { service };
    throw new Error(name);
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../routes/smartgrid.route'), 'utf8'), context);
  context.module.exports({ use(path, actualRouter) { assert.equal(path, '/smartgrid'); assert.equal(actualRouter, router); } });
  async function call(key, body, role = 'dosen') {
    const result = { status: 200, headers: {} };
    const [method, path] = key.split(' ');
    const req = { body, method, path, headers: { authorization: role } };
    const res = { status(n) { result.status = n; return this; }, json(value) { result.body = value; }, set(k, v) { result.headers[k] = v; } };
    let authorized = false; middleware[0](req, res, () => { authorized = true; });
    if (authorized) { middleware[1](req, res, () => {}); await handlers[key](req, res); }
    return result;
  }
  assert.equal((await call('GET /log', {}, 'praktikan')).status, 200);
  assert.equal((await call('POST /target', { voltage: 24 }, 'praktikan')).status, 403);
  for (const body of [{}, [], null, { voltage: 24, address: 5 }, { address: 0, value: 2400 }]) assert.equal((await call('POST /target', body)).status, 400);
  assert.equal(sends.length, 0);
  for (const clusterId of [undefined, null, 'a', 'D', 0]) assert.equal((await call('POST /target', { clusterId, voltage: 24 })).status, 400);
  assert.equal((await call('POST /target', { clusterId: 'A', voltage: 24, sourceId: 1 })).status, 400);
  const accepted = await call('POST /target', { voltage: 24 });
  assert.equal(accepted.status, 202); assert.equal(accepted.headers['Cache-Control'], 'no-store');
  assert.equal((await call('POST /reset', { sourceId: 0 })).status, 202);
  assert.deepEqual(sends, [['target', 24], ['reset', 0]]);
  assert.equal((await call('GET /state')).body.online, false);
  for (const role of ['praktikan', 'plts', 'pltmh', 'pltb']) {
    assert.equal((await call('GET /state', undefined, role)).status, 200);
    assert.equal((await call('POST /target', { voltage: 24 }, role)).status, 403);
    assert.equal((await call('POST /reset', { sourceId: 0 }, role)).status, 403);
  }
  assert.equal((await call('GET /state', undefined, 'unknown')).status, 403);
  assert.equal(sends.length, 2, 'read-only users never reach the hardware publisher');
});
