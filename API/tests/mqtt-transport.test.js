const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { once, EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const mqtt = require('mqtt');
const wire = require('mqtt-packet');
const { readSharedConfig, createSharedGridService } = require('../services/smartgrid/shared');
const { readMqttConfig } = require('../services/realtime/mqtt-config');
const sample = require('./fixtures/smartgrid-hmi.json');

function adapter(config, service, mqttModule = mqtt) {
  const logs = [], context = { module:{exports:{}}, console:{log:(...a) => logs.push(a.join(' ')), warn:(...a) => logs.push(a.join(' '))}, require(name) {
    if (name === 'mqtt') return mqttModule;
    if (name === '../smartgrid/runtime') return {config, service};
    if (name === '../smartgrid/publish') return require('../services/smartgrid/publish');
    if (name === './mqtt-config') return require('../services/realtime/mqtt-config');
    throw new Error(name);
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../services/realtime/mqtt.service'), 'utf8'), context);
  return { init:context.module.exports, logs };
}
test('real MQTT client reads shared HMI packets from local broker without broadcasting commands', {timeout:10000}, async t => {
  const subscriptions = [], published = [], sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket));
    const parser = wire.parser(); socket.on('data', data => parser.parse(data));
    parser.on('packet', packet => {
      if (packet.cmd === 'connect') socket.write(wire.generate({cmd:'connack', returnCode:0, sessionPresent:false}));
      if (packet.cmd === 'subscribe') {
        subscriptions.push(...packet.subscriptions.map(s => s.topic));
        socket.write(wire.generate({cmd:'suback', messageId:packet.messageId, granted:packet.subscriptions.map(() => 0)}));
        for (const extra of [{}, {ESP32_MB_PLTS_VOUT:'1805'}, {ESP32_MB_PLTS_VOUT:'1805', ESP32_MB_PLTS_IOUT:'1250'}]) {
          socket.write(wire.generate({cmd:'publish', topic:'data/telu/smartgrid/01', qos:0, retain:false, payload:JSON.stringify({...sample,...extra})}));
        }
      }
      if (packet.cmd === 'publish') published.push(packet);
      if (packet.cmd === 'disconnect') socket.end();
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let client;
  t.after(async () => { client?.end(true); for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  const config = readSharedConfig({SMARTGRID_TELEMETRY_TOPIC:'data/telu/smartgrid/01'});
  const service = createSharedGridService({config, publish:async () => { throw new Error('must remain read-only'); }});
  const { init } = adapter(config, service);
  client = await init(readMqttConfig({MQTT_URL:`mqtt://127.0.0.1:${server.address().port}`}), [], () => assert.fail('HMI packet leaked to legacy stream'));
  await new Promise((resolve, reject) => {
    let received = 0; const timer = setTimeout(() => reject(new Error('missing MQTT packets')), 4000);
    client.on('message', () => { if (++received === 3) { clearTimeout(timer); resolve(); } });
  });
  assert.deepEqual(subscriptions, ['data/telu/smartgrid/01']);
  const state = service.state(); assert.equal(state.broker.connected, true);
  assert.equal(state.schemaVersion,3);assert.equal(state.grid.online,true);assert.equal(state.grid.snapshot.sources.length,3);
  assert.equal(state.grid.snapshot.sources[0].iout,null);assert.equal(state.grid.snapshot.sources[1].vout,18.05);
  assert.equal(state.grid.snapshot.sources[1].iout,1.25);
  await assert.rejects(service.send('target',20),e=>e.status===503);
  assert.equal(published.length, 0);
  const closed = once(client, 'close'); client.end(true); await closed;
  assert.equal(service.state().broker.connected, false); assert.equal(service.state().grid.online,false);
});
test('transport reports authentication/subscription errors and reconnect without exposing credentials', async () => {
  const client = new EventEmitter(); client.connected = true;
  client.subscribe = (_topics, callback) => callback(null,[{qos:128}]);
  const config = readSharedConfig({SMARTGRID_TELEMETRY_TOPIC:'test/data'});
  const service = createSharedGridService({config, publish:async () => {}});
  const a = adapter(config, service, {connect:() => client});
  await a.init(readMqttConfig({MQTT_URL:'mqtt://example.test', MQTT_USERNAME:'private-user', MQTT_PASSWORD:'private-secret'}), [], () => {});
  assert.equal(service.state().broker.status, 'connecting');
  client.emit('connect'); assert.equal(service.state().broker.status, 'subscription_error');
  client.emit('message', 'test/data', Buffer.from(JSON.stringify(sample)), {retain:false});
  client.emit('error', {code:5, message:'private-secret'});
  assert.match(service.state().broker.error, /autentikasi/); assert.equal(service.state().grid.online, false);
  client.emit('reconnect'); assert.equal(service.state().broker.status, 'reconnecting');
  client.subscribe = (_topics, callback) => callback(null,[{qos:0}]);
  client.emit('connect'); assert.equal(service.state().broker.error, null);
  assert.equal(service.state().grid.online, false, 'fresh telemetry required after reconnect');
  assert.equal(client.listenerCount('message'), 1);
  assert.equal(JSON.stringify({state:service.state(),logs:a.logs}).includes('private-'), false);
});
test('invalid broker configuration never attempts a connection', async () => {
  const config = readSharedConfig({}), service = createSharedGridService({config, publish:async () => {}});
  const a = adapter(config, service, {connect:() => assert.fail('unexpected connect')});
  assert.equal(await a.init(readMqttConfig({}), [], () => {}), null);
  assert.equal(service.state().broker.status, 'unconfigured'); assert.equal(service.state().broker.connected, false);
});
