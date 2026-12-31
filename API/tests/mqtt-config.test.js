const test = require('node:test');
const assert = require('node:assert/strict');
const { readMqttConfig, mqttErrorMessage } = require('../services/realtime/mqtt-config');

test('observed EMQX host and legacy host/port both use MQTT TCP without offline command queuing', () => {
  for (const env of [{MQTT_URL:'mqtt://broker.emqx.io:1883'}, {MQTT_BROKER_HOST:'broker.emqx.io', MQTT_PORT:'1883'}]) {
    const c = readMqttConfig(env); assert.equal(c.configured, true); assert.equal(c.protocol, 'mqtt');
    assert.equal(c.url, 'mqtt://broker.emqx.io:1883'); assert.equal(c.options.queueQoSZero, false); assert.equal(c.options.resubscribe, false);
  }
});
test('broker URL has priority; credentials are separate and transport options are explicit', () => {
  const c = readMqttConfig({ MQTT_URL:'mqtts://example.test:8883', MQTT_BROKER_HOST:'old.test', MQTT_USERNAME:'operator', MQTT_PASSWORD:'private-secret', MQTT_CLIENT_ID:'sisgrid_api' });
  assert.equal(c.configured, true); assert.equal(c.url, 'mqtts://example.test:8883');
  assert.equal(c.options.username, 'operator'); assert.equal(c.options.password, 'private-secret');
  assert.equal(c.options.clientId, 'sisgrid_api'); assert.equal(c.options.rejectUnauthorized, true);
});
test('unsupported/incomplete connections are rejected without exposing embedded secrets', () => {
  for (const env of [{}, {MQTT_URL:'https://example.test'}, {MQTT_URL:'mqtt://u:private-secret@example.test'}, {MQTT_URL:'mqtt://example.test/path'},
    {MQTT_URL:'mqtt://example.test:0'}, {MQTT_URL:'mqtt://example.test?q=private-secret'}, {MQTT_BROKER_HOST:'example.test/path'},
    {MQTT_BROKER_HOST:'example.test', MQTT_PORT:'99999'}, {MQTT_BROKER_HOST:'example.test', MQTT_PASSWORD:'private-secret'},
    {MQTT_BROKER_HOST:'example.test', MQTT_CLIENT_ID:'bad/id'}]) {
    const c = readMqttConfig(env); assert.equal(c.configured, false, JSON.stringify(env)); assert.equal(c.url, null);
    assert.equal(JSON.stringify(c).includes('private-secret'), false);
  }
});
test('TLS certificates are loaded on server and verified for MQTT and secure WebSocket', () => {
  const paths = [], read = p => { paths.push(p); return Buffer.from(p); };
  const c = readMqttConfig({MQTT_URL:'wss://example.test:8084/mqtt', MQTT_TLS_CA_FILE:'ca.pem', MQTT_TLS_CERT_FILE:'client.pem', MQTT_TLS_KEY_FILE:'key.pem'}, read);
  assert.equal(c.configured, true); assert.deepEqual(paths, ['ca.pem','client.pem','key.pem']);
  assert.equal(c.options.rejectUnauthorized, true); assert.equal(c.options.wsOptions.rejectUnauthorized, true);
  assert.equal(c.options.wsOptions.key.toString(), 'key.pem');
  assert.equal(readMqttConfig({MQTT_URL:'mqtt://example.test', MQTT_TLS_CA_FILE:'ca.pem'}, read).configured, false);
  assert.equal(readMqttConfig({MQTT_URL:'mqtts://example.test', MQTT_TLS_CERT_FILE:'client.pem'}, read).configured, false);
  const missing = readMqttConfig({MQTT_URL:'mqtts://example.test', MQTT_TLS_CA_FILE:'private/path'}, () => { throw new Error('private/path'); });
  assert.equal(missing.configured, false); assert.equal(JSON.stringify(missing).includes('private/path'), false);
});
test('connection error messages are useful and do not echo raw broker/credential details', () => {
  for (const [code, expected] of [['EAI_AGAIN', /DNS/], ['ECONNREFUSED', /ditolak/], ['135', /autentikasi/], ['CERT_HAS_EXPIRED', /TLS/], ['ETIMEDOUT', /waktu/]]) {
    const message = mqttErrorMessage({code, message:'private-secret'}); assert.match(message, expected); assert.equal(message.includes('private-secret'), false);
  }
});
