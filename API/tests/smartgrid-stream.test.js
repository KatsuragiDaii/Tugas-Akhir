const test = require('node:test');
const assert = require('node:assert/strict');
const { createSharedGridService, readSharedConfig } = require('../services/smartgrid/shared');
const { LIMITS } = require('../services/smartgrid/protocol');
const data = require('./fixtures/smartgrid-mqttx-10v.json');
const topic = 'data/telu/smartgrid/01';

function fixture(publish = async () => {}) {
  let delta = 0;
  const service = createSharedGridService({
    config: readSharedConfig({ SMARTGRID_TELEMETRY_TOPIC:topic, SMARTGRID_COMMAND_TOPIC:'private/control', SMARTGRID_COMMAND_FORMAT:'hmi-tags' }),
    publish, now: () => Date.now() + delta,
  });
  service.setConnected(true);
  service.setBrokerStatus({configured:true,connected:true,status:'connected'});
  return {
    service, advance(ms) { delta += ms; },
    receive: (packet = data, metadata = { qos:0 }) => service.receive(topic,packet,metadata),
  };
}

test('initial state and each HMI reading reach subscribers without polling or retained replay', async () => {
  const f = fixture(), frames = [], second = [];
  const stop = f.service.subscribe(value => frames.push(value));
  assert.equal(frames[0].grid.snapshot,null);
  f.receive(data,{retained:true});
  f.service.receive(topic + '/other',data);
  assert.equal(frames.length,1);
  f.receive();
  const stopSecond = f.service.subscribe(value => second.push(value));
  assert.equal(frames.length,2);
  assert.equal(second[0].grid.snapshot.targetVoltage,10);
  f.receive({...data,ESP32_MB_PLTS_VOUT:'1205'});
  f.receive({...data,ESP32_MB_PLTS_VOUT:'1004'});
  assert.deepEqual(frames.slice(1).map(v => v.grid.snapshot.sources[1].vout),[9.99,12.05,10.04]);
  assert.deepEqual(second.map(v => v.grid.snapshot.sequence),[1,2,3]);
  stopSecond();
  f.receive({...data,ESP32_MB_PLTS_VOUT:'bad'});
  assert.equal(frames.at(-1).grid.online,false);
  assert.match(frames.at(-1).grid.telemetryError,/PLTS_VOUT/);
  f.receive();
  assert.equal(frames.at(-1).grid.online,true);
  assert.equal(second.length,3);
  f.service.setConnected(false);
  f.service.setBrokerStatus({connected:false,status:'offline'});
  await Promise.resolve();
  assert.equal(frames.at(-1).broker.status,'offline');
  assert.equal(frames.at(-1).grid.online,false);
  f.service.setConnected(true);
  f.service.setBrokerStatus({connected:true,status:'connected'});
  f.receive(data,{retained:true});
  await Promise.resolve();
  assert.equal(frames.at(-1).grid.online,false);
  f.receive();
  assert.equal(frames.at(-1).grid.online,true);
  stop();
  const count = frames.length;
  f.receive();
  assert.equal(frames.length,count);
});

test('command lifecycle and readback reach all clients without an HTTP state read', async () => {
  const writes=[], events=[];
  const f=fixture(async (topic,body)=>writes.push(body));
  f.receive();
  const stop=f.service.subscribe(state => events.push(state.grid.command?.status));
  await f.service.send('target',12);
  f.receive({...data, ESP32_MB_TARGET_V:'1200'});
  assert.deepEqual(events,[undefined,'publishing','waiting','confirmed']);
  assert.deepEqual(writes,[{ESP32_MB_TARGET_V:1200}]);
  stop();
  const failed=fixture(async()=>{throw Error('no connection');});
  failed.receive();
  const unsubscribe=failed.service.subscribe(state=>events.push(state.grid.command?.status));
  await assert.rejects(failed.service.send('target',11));
  assert.equal(events.at(-1),'failed');
  unsubscribe();
});

test('the next deadline pushes stale and timeout changes when the source goes silent', async () => {
  for (const pending of [false,true]) {
    const f=fixture();
    f.receive();
    if (pending) await f.service.send('target',12);
    f.advance((pending ? LIMITS.commandTimeoutMs : LIMITS.staleAfterMs)-65);
    let initial,stop;
    const changed=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('deadline not sent')),1200);
      stop=f.service.subscribe(state=>{
        if (!initial) {initial=state.grid;return;}
        clearTimeout(timer);
        resolve(state.grid);
      });
    });
    stop();
    if(pending){
      assert.equal(initial.command.status,'waiting');
      assert.equal(changed.command.status,'timeout');
    } else {
      assert.equal(initial.online,true);
      assert.equal(changed.online,false);
    }
    assert.equal(changed.snapshot.sequence,1);
  }
});
