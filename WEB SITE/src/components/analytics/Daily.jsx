import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { db } from "~/lib/db";
import { deviceLogDate, deviceLogTime, fetchDeviceLogDay, downloadDeviceLogCsv } from "~/lib/device-log";
import { unitFor, saveUnits } from "~/lib/current-units.mjs";

const plants=["plts","pltb","pltmh"];
const parameters=[{key:"voltage",label:"Voltage",chartUnit:"V"},{key:"current",label:"Current",chartUnit:"mA"},{key:"power",label:"Power",chartUnit:"W"}];
const fmt=(n,unit)=>Number.isFinite(n)?n.toLocaleString("id-ID",{maximumSignificantDigits:5})+" "+unit:"—";
export default function Daily(){
  const {auth}=UseAuthCtx();
  const [plant,setPlant]=createSignal("pltmh"),[day,setDay]=createSignal(deviceLogDate());
  const [rows,setRows]=createSignal([]),[busy,setBusy]=createSignal(false),[note,setNote]=createSignal("");
  const [units,setUnits]=createSignal(Object.fromEntries(plants.map(p=>[p,unitFor(p)])));
  const [error,setError]=createSignal("");
  let job;
  onCleanup(()=>job?.abort());
  function clear(){setRows([]);setNote("");}
  async function run(){
    clear();setBusy(true);job=new AbortController();
    try{
      const records=await fetchDeviceLogDay(args=>db.log.devicePage(args),{token:auth()?.token,plant:plant(),date:day(),signal:job.signal},n=>setNote(n+" sampel dimuat…"));
      setRows(records);
      setNote(records.length?records.length+" sampel · "+plant().toUpperCase()+" · "+day()+" WIB":"Tidak ada log pada tanggal ini. Coba tanggal lain.");
    }catch(e){setNote(e.message)}finally{setBusy(false)}
  }
  const stats=createMemo(()=>{
    const valid=rows().filter(r=>Number.isFinite(r.readings.power));
    if(!valid.length)return null;
    const peak=valid.reduce((a,b)=>a.readings.power>b.readings.power?a:b);
    const avg=valid.reduce((v,r)=>v+r.readings.power,0)/valid.length;
    return {avg,peak,valid:valid.length,zero:valid.filter(r=>r.readings.current===0).length};
  });
  function apply(){
    try{saveUnits(units());location.reload()}catch{setError("Pengaturan tidak dapat disimpan di browser ini.")}
  }
  return <section class="act-card">
    <h3>Analisis log harian</h3>
    <div class="daily-tools">
      <label>Pembangkit<select disabled={busy()} value={plant()} onChange={e=>{clear();setPlant(e.currentTarget.value)}}><For each={plants}>{p=><option value={p} selected={p===plant()}>{p.toUpperCase()}</option>}</For></select></label>
      <label>Tanggal (WIB)<input type="date" value={day()} max={deviceLogDate()} disabled={busy()} onInput={e=>{clear();setDay(e.currentTarget.value)}}/></label>
      <button class="ea-secondary" disabled={!day()||busy()} onClick={run}>{busy()?"Memuat…":"Analisis sekarang"}</button>
      <button class="ea-secondary" disabled={!rows().length} onClick={()=>downloadDeviceLogCsv(parameters,rows(),plant(),day())}>Unduh CSV</button>
    </div>
    <p role="status">{note()}</p>
    <Show when={stats()}>{s=><div class="daily-result">
      <div>Rata-rata sampel<b>{fmt(s().avg,"W")}</b></div>
      <div>Daya puncak<b>{fmt(s().peak.readings.power,"W")}</b>{deviceLogTime(s().peak.recordedAt).slice(11)} WIB</div>
      <div>Arus saat puncak<b>{fmt(s().peak.readings.current,"mA")}</b>{fmt(s().peak.readings.voltage,"V")}</div>
      <div>Sampel berarus nol<b>{s().zero} / {s().valid}</b></div>
    </div>}</Show>
    <Show when={rows().length&&!stats()}><p>Tidak ada pasangan tegangan dan arus yang valid.</p></Show>
    <p>Asumsi satuan sensor sebelum konversi · {plants.map(p=>p.toUpperCase()+" "+unitFor(p)).join(" · ")}. Periksa skala HMI sebelum memakai hasil.</p>
    <details><summary>Atur satuan sensor</summary>
      <p>Jika sensor mengirim 0,03 untuk 30 mA, pilih A. Jika mengirim 30, pilih mA. Pengaturan berlaku di browser ini untuk log dan pembacaan langsung. Smartgrid memiliki skala tersendiri. Menyimpan akan memuat ulang halaman.</p>
      <div class="daily-tools"><For each={plants}>{p=><label>{p.toUpperCase()}<select onChange={e=>{const value=e.currentTarget.value;setUnits(old=>({...old,[p]:value}))}}><option selected={units()[p]==="mA"}>mA</option><option selected={units()[p]==="A"}>A</option></select></label>}</For>
      <button class="ea-secondary" onClick={apply} disabled={busy()}>Simpan dan muat ulang</button></div><p>{error()}</p>
    </details>
  </section>
}
