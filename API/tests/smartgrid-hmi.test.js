const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeHmiTags, decodeTelemetry } = require('../services/smartgrid/hmi');
const { readSharedConfig, createSharedGridService } = require('../services/smartgrid/shared');
const { LIMITS } = require('../services/smartgrid/protocol');
const sample = require('./fixtures/smartgrid-hmi.json');
const packet = overrides => ({ ...sample, ...overrides });
function fixture(extra = {}) {
  let time = 100000;
  const writes = [], config = readSharedConfig({ SMARTGRID_TELEMETRY_TOPIC:'data/telu/smartgrid/01', ...extra });
  const service = createSharedGridService({ config, now: () => time, publish:async(topic,message) => writes.push({topic,message}) });
  service.setConnected(true);
  return { service,config,writes,advance:ms => {time += ms;}, grid:() => service.state().grid };
}
test('MQTTX named numeric strings use register scales; missing PLTMH current remains unknown', () => {
  const data = decodeHmiTags(sample);
  assert.equal(data.targetVoltage, 24);
  assert.deepEqual(data.sources.map(s => [s.name, s.vout, s.iout, s.status]), [['PLTMH', 0.38, null, 0], ['PLTS', 23.99, 0, 1], ['PLTB', 0.48, 0, 0]]);
  assert.equal(data.sources[0].power, null); assert.equal(data.sources[1].vin, 17.72);
  assert.equal(data.sources[1].kp, 15); assert.equal(data.sources[1].ki, 25);
  assert.equal(data.sources[1].kd, 0.2); assert.equal(data.sources[1].ovp, 30); assert.equal(data.sources[1].ocp, 5);
  assert.deepEqual([data.overloadSource, data.suggestedDonor], [99, 99]);
  assert.equal(data.telemetryWarnings.length, 1); assert.match(data.telemetryWarnings[0], /ESP32_MB_PLTMH_IOUT/);
});
test('HMI decoder accepts real zeros and numeric uint16, rejecting coercion and malformed values', () => {
  for (const raw of [0, '0', '0000', 65535, '65535']) assert.equal(decodeHmiTags(packet({ ESP32_MB_PLTS_IOUT: raw })).sources[1].iout, Number(raw) / 1000);
  for (const raw of ['', ' ', ' 25', '1e3', '0x20', '1.2', '-1', true, null, [], {}, NaN, Infinity, 65536, 0.2]) {
    assert.throws(() => decodeHmiTags(packet({ ESP32_MB_PLTS_IOUT: raw })), /uint16/);
  }
  for (const key of ['ESP32_MB_TARGET_V', 'ESP32_MB_PLTMH_STATUS', 'ESP32_MB_PLTS_STATUS', 'ESP32_MB_PLTB_STATUS']) {
    const data = packet(); delete data[key]; assert.throws(() => decodeHmiTags(data), /belum diterima/);
  }
  assert.throws(() => decodeHmiTags(packet({ ESP32_MB_PLTS_STATUS: '3' })), /Status/);
  assert.throws(() => decodeHmiTags(packet({ ESP32_MB_LS_SUGGESTED_DONOR: '77' })), /donor/);
  assert.throws(() => decodeTelemetry({ ...sample, registers: Array(34).fill(0) }), /dua format/);
});
test('optional HMI fields stay null and a heartbeat without measurements is not live data', () => {
  const minimal = { ESP32_MB_TARGET_V: '2400', ESP32_MB_PLTMH_STATUS: '0', ESP32_MB_PLTS_STATUS: '1', ESP32_MB_PLTB_STATUS: '0' };
  assert.throws(() => decodeHmiTags(minimal), /pengukuran/);
  const data = decodeHmiTags({ ...minimal, ESP32_MB_PLTS_VOUT: '2399' });
  assert.equal(data.overloadSource, null); assert.equal(data.suggestedDonor, null);
  assert.equal(data.sources[1].iout, null); assert.equal(data.sources[1].vin, null);
});
test('one HMI packet supplies three real sources, never three copies or fictitious cluster sensors', () => {
  const f=fixture(); assert.equal(f.service.receive('data/telu/smartgrid/01',sample),true);
  const state=f.service.state(); assert.equal(state.schemaVersion,3); assert.equal(state.grid.online,true);
  assert.equal(state.grid.snapshot.sources.length,3); assert.equal(state.clusters,undefined);
  assert.deepEqual(state.distribution,{mode:'planning',hardwareSwitchingAvailable:false});
  assert.equal(f.service.receive('data/telu/smartgrid/02',sample),false);
  f.advance(LIMITS.staleAfterMs);assert.equal(f.grid().online,false);
});
test('missing values never borrow old packets and receipt time governs liveness', () => {
  const f=fixture();f.service.receive('data/telu/smartgrid/01',packet({ESP32_MB_PLTMH_IOUT:'999',_terminalTime:'2099-01-01'}));
  assert.equal(f.grid().snapshot.sources[0].iout,.999);f.advance(1000);
  f.service.receive('data/telu/smartgrid/01',sample);assert.equal(f.grid().snapshot.sources[0].iout,null);
  assert.equal(f.grid().snapshot.receivedAt,101000);f.service.setConnected(false);f.service.setConnected(true);
  f.service.receive('data/telu/smartgrid/01',sample,{retained:true});assert.equal(f.grid().online,false);
  f.service.receive('data/telu/smartgrid/01',sample);assert.equal(f.grid().online,true);
});
test('monitoring works without a write topic; unknown or implicit HMI write formats stay locked', async () => {
  for(const extra of [{},{SMARTGRID_COMMAND_TOPIC:'test/write'},{SMARTGRID_COMMAND_TOPIC:'test/write',SMARTGRID_COMMAND_FORMAT:'unsupported'}]) {
    const f=fixture(extra);f.service.receive('data/telu/smartgrid/01',sample);
    assert.equal(f.grid().online,true);assert.equal(f.grid().controlConfigured,false);
    await assert.rejects(f.service.send('target',20),e=>e.status===503);assert.equal(f.writes.length,0);
  }
});
test('configured global target and reset use HMI tags and require actual source readback', async () => {
  const f=fixture({SMARTGRID_COMMAND_TOPIC:'test/write',SMARTGRID_COMMAND_FORMAT:'hmi-tags'});
  f.service.receive('data/telu/smartgrid/01',sample);await f.service.send('target',20);
  assert.deepEqual(f.writes,[{topic:'test/write',message:{ESP32_MB_TARGET_V:2000}}]);
  assert.equal(f.grid().command.status,'waiting');assert.equal(f.grid().snapshot.targetVoltage,24);
  f.service.receive('data/telu/smartgrid/01',packet({ESP32_MB_TARGET_V:'2000',ESP32_MB_PLTMH_STATUS:'2'}));
  assert.equal(f.grid().command.status,'confirmed');assert.equal(f.grid().snapshot.sources[1].vout,23.99);
  await f.service.send('reset',0);assert.deepEqual(f.writes[1],{topic:'test/write',message:{ESP32_MB_CMD_RESET_FAULT:0}});
  f.service.receive('data/telu/smartgrid/01',packet({ESP32_MB_CMD_RESET_FAULT:'0',ESP32_MB_PLTMH_STATUS:'2'}));assert.equal(f.grid().command.status,'waiting');
  f.service.receive('data/telu/smartgrid/01',sample);assert.equal(f.grid().command.status,'confirmed');
});
test('cluster routing plans and arbitrary writes cannot reach the physical publisher', async () => {
  const f=fixture({SMARTGRID_COMMAND_TOPIC:'test/write',SMARTGRID_COMMAND_FORMAT:'hmi-tags'});f.service.receive('data/telu/smartgrid/01',sample);
  await assert.rejects(f.service.send('routing',{A:['pltmh','pltb']}),e=>e.status===400);
  await assert.rejects(f.service.send('target',24.01),e=>e.status===400);assert.equal(f.writes.length,0);
});
