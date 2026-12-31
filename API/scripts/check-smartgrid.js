// Read-only check: no SQL/login and no command publication.
const path = require('node:path');
require('dotenv').config({path:process.env.SMARTGRID_ENV_FILE || path.resolve(__dirname,'../.env')});
const mqtt = require('mqtt');
const {readMqttConfig,mqttErrorMessage} = require('../services/realtime/mqtt-config');
const {readSharedConfig,createSharedGridService} = require('../services/smartgrid/shared');
const broker=readMqttConfig(process.env),config=readSharedConfig(process.env);
if(!broker.configured || !config.configured) {
  console.error(broker.error || 'Isi SMARTGRID_TELEMETRY_TOPIC pada API/.env.');process.exitCode=2;
} else {
  const service=createSharedGridService({config,publish:async()=>{throw new Error('Diagnostik hanya membaca.');}});
  let client,finished=false;
  const finish=code=>{if(finished)return;finished=true;clearTimeout(timer);process.exitCode=code;client?.end(true);};
  const timer=setTimeout(()=>{console.error('Belum ada paket valid non-retained dalam 15 detik. Periksa publisher dan topik HMI.');finish(1);},15000);
  try{client=mqtt.connect(broker.url,{...broker.options,clientId:`sisgrid_check_${process.pid}_${Date.now()}`,reconnectPeriod:0,queueQoSZero:false});}
  catch(error){console.error(mqttErrorMessage(error));finish(1);}
  client?.on('connect',()=>{
    service.setConnected(true);console.log('Broker tersambung. Hanya membaca pengukuran; tidak mengirim perintah.');
    client.subscribe(config.telemetryTopics,{qos:0},(error,granted)=>{if(error || granted?.some(g=>g.qos===128)){console.error('Langganan ditolak. Periksa izin baca topik.');finish(1);}});
  });
  client?.on('message',(topic,buffer,packet)=>{
    if(finished)return;if(packet.retain){console.log('Paket retained dilewati; menunggu pengukuran baru.');return;}
    let payload;try{payload=JSON.parse(buffer.toString());}catch(_){console.error('Pesan diterima tetapi JSON tidak valid.');return;}
    if(!service.receive(topic,payload,{retained:false,qos:packet.qos})){console.error(service.state().grid.telemetryError || 'Paket tidak cocok dengan topik data.');return;}
    const grid=service.state().grid;
    console.log(JSON.stringify({status:'telemetri_aktif',topik:grid.telemetryTopic,qos:grid.snapshot.qos,
      waktuHmi:grid.snapshot.terminalTime,grup:grid.snapshot.groupName,targetGlobalV:grid.snapshot.targetVoltage,
      sumber:grid.snapshot.sources.map(s=>({nama:s.name,vinV:s.vin,voutV:s.vout,ioutA:s.iout,status:s.status})),
      peringatan:grid.snapshot.telemetryWarnings,kontrolDikonfigurasi:grid.controlConfigured,distribusiCluster:'rencana_praktikum'},null,2));finish(0);
  });
  client?.on('error',error=>{console.error(mqttErrorMessage(error));finish(1);});
  client?.on('close',()=>{service.setConnected(false);if(!finished){console.error('Sambungan ditutup sebelum pengukuran diterima.');finish(1);}});
}
