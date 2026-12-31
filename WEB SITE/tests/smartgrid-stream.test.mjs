import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { io } from 'socket.io-client';
import { openSmartGridStream } from '../src/lib/smartgrid-stream.js';
import { readDistribution } from '../src/lib/distribution-grid.js';

const api = createRequire(new URL('../../API/package.json',import.meta.url));
const jwt = api('jsonwebtoken');
const createSockets = api('./services/realtime/socket.service.js');
const { attachSmartGridSocket } = api('./services/smartgrid/socket.js');
const { createSharedGridService,readSharedConfig } = api('./services/smartgrid/shared.js');
const sample = api('./tests/fixtures/smartgrid-mqttx-10v.json');
const topic = 'data/telu/smartgrid/01';

async function fixture(t, runtime) {
  const requests=[],upgrades=[],writes=[],secret=randomBytes(32);
  const http=createServer();
  const sockets=createSockets(http,[],()=>{});
  const service=runtime ?? createSharedGridService({
    config:readSharedConfig({SMARTGRID_TELEMETRY_TOPIC:topic,SMARTGRID_COMMAND_TOPIC:'private/control',SMARTGRID_COMMAND_FORMAT:'hmi-tags'}),
    publish:async (_,msg)=>writes.push(msg)
  });
  const channel=attachSmartGridSocket(sockets,service,(token,done)=>jwt.verify(token,secret,done));
  http.on('upgrade',req=>upgrades.push(req.url));
  http.on('request',req=>requests.push(req.url));
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  if (!runtime) {
    service.setConnected(true);
    service.setBrokerStatus({configured:true,connected:true,status:'connected'});
  }
  const stops=[];
  t.after(async()=>{
    stops.forEach(stop=>stop());
    await new Promise(resolve=>sockets.close(resolve));
  });
  const host='http://127.0.0.1:'+http.address().port;
  const sign=(role='praktikan',duration=120)=>jwt.sign({id:5,role},secret,{expiresIn:duration});
  const start=(token=sign())=>{
    const frames=[],statuses=[],events=new EventEmitter();
    const stop=openSmartGridStream({host:host+'/',token,
      onState(value,at){ frames.push(value);events.emit('frame',value); },
      onStatus(status,message){ statuses.push(status);events.emit(status,message); }
    });
    stops.push(stop);
    return {frames,statuses,stop,next:async (name='frame')=>(await once(events,name))[0]};
  };
  return {host,sign,start,channel,requests,upgrades,writes,service};
}

test('real WebSocket receives signed initial state and every burst, with no HTTP poll or control channel', {timeout:6000},async t=>{
  const f=await fixture(t);
  f.service.receive(topic,sample,{qos:0});
  const stream=f.start('Bearer '+f.sign());
  const initial=await stream.next();
  assert.deepEqual(stream.statuses,['connecting','connected']);
  assert.equal(initial.grid.snapshot.qos,0);
  assert.deepEqual(readDistribution(initial).nodes.map(n=>[n.vin,n.vout,n.iout]),[[18.06,9.99,0],[0,.36,null],[0,.49,0]]);
  for(const v of ['1000','1200','2400']) f.service.receive(topic,{...sample,ESP32_MB_TARGET_V:v});
  while(stream.frames.length<4) await stream.next();
  assert.deepEqual(stream.frames.map(frame=>frame.grid.snapshot.targetVoltage),[10,10,12,24]);
  assert.deepEqual(stream.frames.map(frame=>frame.grid.snapshot.sequence),[1,2,3,4]);
  assert.equal(f.requests.length,0);
  assert.equal(f.upgrades.length,1);
  assert.match(f.upgrades[0],/transport=websocket/);
  assert.doesNotMatch(f.upgrades[0],/token|authorization|Bearer/i);
  assert.deepEqual(f.writes,[]);
  const [client]=f.channel.sockets.values();
  const closed=once(client,'disconnect');
  stream.stop();
  await closed;
  assert.equal(f.channel.sockets.size,0);
  f.service.receive(topic,sample);
  assert.equal(stream.frames.length,4);
});

test('MQTT TCP adapter pushes 10 V and 24 V to the actual WebSocket reader without HTTP or device writes', {timeout:7000},async t=>{
  const wire=api('mqtt-packet');
  const sockets=new Set(),writes=[];
  const broker=createTcpServer(socket=>{
    sockets.add(socket);
    socket.on('close',()=>sockets.delete(socket));
    socket.on('error',()=>{});
    const parser=wire.parser();
    socket.on('data',data=>parser.parse(data));
    parser.on('packet',packet=>{
      if(packet.cmd==='connect') socket.write(wire.generate({cmd:'connack',returnCode:0,sessionPresent:false}));
      if(packet.cmd==='publish') writes.push(packet);
      if(packet.cmd!=='subscribe') return;
      assert.deepEqual(packet.subscriptions.map(s=>[s.topic,s.qos]),[[topic,0]]);
      socket.write(wire.generate({cmd:'suback',messageId:packet.messageId,granted:[0]}));
      for(const payload of [sample,api('./tests/fixtures/smartgrid-hmi.json')]) {
        socket.write(wire.generate({cmd:'publish',topic,qos:0,retain:false,payload:JSON.stringify(payload)}));
      }
    });
  });
  await new Promise(resolve=>broker.listen(0,'127.0.0.1',resolve));
  let mqtt;
  const config={SMARTGRID_TELEMETRY_TOPIC:topic,SMARTGRID_COMMAND_TOPIC:''};
  const saved=Object.keys(config).map(key=>[key,process.env[key]]);
  Object.assign(process.env,config);
  t.after(async()=>{
    for(const [key,value] of saved) {
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
    mqtt?.end(true);
    for(const socket of sockets) socket.destroy();
    await new Promise(resolve=>broker.close(resolve));
  });
  const {service}=api('./services/smartgrid/runtime.js');
  const startMqtt=api('./services/realtime/mqtt.service.js');
  const f=await fixture(t,service);
  const reader=f.start();
  assert.equal((await reader.next()).grid.snapshot,null);
  mqtt=await startMqtt('mqtt://127.0.0.1:'+broker.address().port,[],()=>assert.fail('Unexpected legacy message'));
  while(reader.frames.at(-1).grid.snapshot?.sequence!==2) await reader.next();
  const readings=reader.frames.filter(s=>s.grid.online);
  assert.deepEqual(readings.map(s=>s.grid.snapshot.targetVoltage),[10,24]);
  assert.deepEqual(readings.map(s=>readDistribution(s).nodes[0].vout),[9.99,23.99]);
  assert.ok(readings.every(s=>s.grid.snapshot.qos===0 && s.broker.connected && readDistribution(s).nodes[1].iout===null));
  assert.equal(f.upgrades.length,1);
  assert.deepEqual(f.requests,[]);
  assert.deepEqual(writes,[]);
});

test('rejects unsigned, expired and unauthorized readers, and rejects HTTP long polling', {timeout:5500},async t=>{
  const f=await fixture(t);
  for (const token of ['', 'not-signed',f.sign('admin',-1),f.sign('unknown')]) {
    const stream=f.start(token);
    await stream.next('blocked');
    assert.equal(stream.frames.length,0);
  }
  const client=io(f.host+'/smartgrid',{forceNew:true,reconnection:false,transports:['polling'],auth:{token:f.sign()}});
  t.after(()=>client.disconnect());
  const [error]=await once(client,'connect_error');
  assert.equal(error.data.status,426);
  client.disconnect();
  assert.equal(f.channel.sockets.size,0);
});

test('server enforces expiry on a connected reader with no incoming device data', {timeout:5200}, async t=>{
  const f=await fixture(t);
  const reader=f.start(f.sign('admin',2));
  await reader.next();
  assert.match(await reader.next('blocked'),/masuk kembali/);
  assert.equal(f.channel.sockets.size,0);
  assert.equal(reader.frames.length,1);
});

test('loss and reconnect restore the newest state exactly once and require fresh readings after a broker outage', {timeout:7500},async t=>{
  const f=await fixture(t);
  f.service.receive(topic,sample);
  const stream=f.start();
  await stream.next();
  const [client]=f.channel.sockets.values();
  const down=stream.next('reconnecting');
  client.conn.close();
  await down;
  const resumed=stream.next();
  f.service.receive(topic,{...sample,ESP32_MB_PLTS_VOUT:'1999'});
  assert.equal((await resumed).grid.snapshot.sources[1].vout,19.99);
  assert.equal(f.channel.sockets.size,1);
  for(const connected of [false,true]){
    const update=stream.next();
    f.service.setConnected(connected);
    const state=await update;
    assert.equal(state.grid.online,false);
    assert.equal(readDistribution(state).nodes[0].vin,null);
  }
  const next=stream.next();
  f.service.receive(topic,sample,{retained:true});
  f.service.receive(topic,sample,{qos:0});
  assert.equal((await next).grid.online,true);
  assert.deepEqual(stream.frames.map(s=>s.grid.snapshot.sequence),[1,2,2,2,3]);
  assert.deepEqual(stream.statuses,['connecting','connected','reconnecting','connected']);
  assert.equal(f.requests.length,0);
  assert.equal(f.upgrades.length,2);
  assert.equal(f.writes.length,0);
});

test('delayed frames do not become fresh and incompatible payloads stop the stream',()=>{
  const socket=new EventEmitter();
  socket.off=()=>socket.removeAllListeners();
  socket.connect=()=>{socket.connected=true;socket.emit('connect');};
  socket.disconnect=()=>{socket.connected=false;};
  let clock=300000;
  const ages=[],status=[];
  const stop=openSmartGridStream({host:'https://example.test',token:'login',connect:()=>socket,now:()=>clock,
    onState:(_,at)=>ages.push(clock-at),onStatus:value=>status.push(value)});
  const data={schemaVersion:3,grid:{},distribution:{mode:'planning'},serverTime:1000};
  socket.emit('smartgrid:state',data);
  clock+=11000;
  socket.emit('smartgrid:state',{...data,serverTime:2000});
  assert.deepEqual(ages,[0,10000]);
  socket.emit('smartgrid:state',{...data,schemaVersion:2});
  assert.equal(status.at(-1),'unavailable');
  assert.equal(socket.listenerCount('smartgrid:state'),0);
  assert.equal(socket.connected,false);
  stop();
});
