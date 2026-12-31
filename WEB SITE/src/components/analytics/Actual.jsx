import Daily from "./Daily";
﻿import { createEffect, createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { db } from "~/lib/db";
import { smartgridApi } from "~/lib/smartgrid-api";
import { gridIsFresh } from "~/lib/smartgrid";
import { summarize } from "./measure.mjs";
import "./actual.css";

const plants = ["plts","pltb","pltmh"];
const colors = ["#a6600a","#16756b","#3266a4"];
const time = t => t ? new Date(t).toLocaleTimeString("id-ID",{timeZone:"Asia/Jakarta",hour12:false}) : "—";
const fmt = (n,u="",digits=2) => Number.isFinite(n) ? n.toLocaleString("id-ID",{minimumFractionDigits:Math.min(2,digits),maximumFractionDigits:digits})+u : "—";
const keyDay = t => new Date(t+7*3600000).toISOString().slice(0,10);

function Trend(props) {
  const plot = createMemo(() => {
    const pts=props.data, vals=pts.map(p=>p.readings.power);
    const lo=Math.min(0,...vals), hi=Math.max(0,...vals);
    const coords=pts.map(p=>[4+292*(1-(props.now-p.receivedAt)/600000),74-66*(p.readings.power-lo)/(hi-lo||1)]);
    return {coords,lo,hi,path:coords.map(([x,y],i)=>(!i||pts[i].receivedAt-pts[i-1].receivedAt>11000?"M":"L")+x+" "+y).join(" ")};
  });
  return <div class="act-trend">
    <div class="act-row"><span>Daya · 10 menit</span><span>{props.data.length} sampel</span></div>
    <Show when={props.data.length} fallback={<div class="act-empty">Belum ada sampel daya</div>}>
      <svg viewBox="0 0 300 82" role="img" aria-label={"Daya "+props.name+" dari "+fmt(plot().lo," W",5)+" sampai "+fmt(plot().hi," W",5)}>
        <path d="M4 8H296 M4 41H296 M4 74H296" stroke="#dce5e7" stroke-dasharray="3 3"/>
        <path d={plot().path} fill="none" stroke="currentColor" stroke-width="2.3"/>
        <For each={plot().coords}>{p=><circle cx={p[0]} cy={p[1]} r="1.65" fill="currentColor"/>}</For>
      </svg>
    </Show>
    <div class="act-row"><span>{time(props.now-600000)}</span><span>{time(props.now)}</span></div>
  </div>;
}

export default function Actual() {
  const {auth}=UseAuthCtx();
  const [feeds,setFeeds]=createSignal({}),[clock,setClock]=createSignal(Date.now());
  const token=createMemo(()=>auth()?.token);
  createEffect(()=>{
    const session=token();
    setFeeds({});
    if(!session)return;
    const ctrl=new AbortController(), signal=ctrl.signal;
    const busy=new Set();
    async function load(key) {
      if(busy.has(key)||signal.aborted)return;
      busy.add(key);
      try {
        const now=Date.now();
        const res=key==="grid" ? await smartgridApi.state(session,signal) :
          await db.log.devicePage({token:session, plant:key, date:keyDay(now), limit:125, signal});
        if(key!=="grid" && keyDay(now)!==keyDay(now-600000)){
          const prev=await db.log.devicePage({token:session,plant:key,date:keyDay(now-600000),limit:125,signal});
          res.data=[...res.data,...prev.data];
        }
        if(!signal.aborted)setFeeds(old=>({...old,[key]:{res,at:Date.now()}}));
      } catch(e) {
        if(!signal.aborted)setFeeds(old=>({...old,[key]:{...old[key],error:e.message}}));
      } finally {busy.delete(key);}
    }
    const refresh=()=>[...plants,"grid"].forEach(load);
    refresh();
    const interval=setInterval(refresh,5000), tick=setInterval(()=>setClock(Date.now()),1000);
    onCleanup(()=>{ctrl.abort();clearInterval(interval);clearInterval(tick);});
  });
  const feed=()=>feeds().grid;
  const grid=()=>feed()?.res?.grid;
  const active=()=>!feed()?.error && gridIsFresh(grid(),clock()-feed()?.at);
  const sources=()=>active()?grid().snapshot.sources:[];
  const advice=createMemo(()=>{
    if(!active())return "Tunggu pembacaan Smartgrid terbaru sebelum menilai distribusi.";
    const running=sources().filter(s=>s.status===1 && Number.isFinite(s.power) && s.power>0).sort((a,b)=>b.power-a.power);
    if(!running.length)return "Belum ada sumber aktif dengan daya keluaran positif yang terukur. Periksa arus dan beban sebelum merencanakan distribusi.";
    return "Daya keluaran terbesar terukur pada "+running[0].name+" ("+fmt(running[0].power," W",5)+"). Periksa kapasitas tersisa dan kebutuhan beban di perencanaan cluster sebelum mengubah pembagian daya.";
  });
  return <div class="act-wrap">
    <Daily/>
    <div class="act-row"><strong>Log pembangkit · WIB</strong><span>Pembaruan otomatis tiap 5 detik</span></div>
    <div class="act-cards"><For each={plants}>{(key,i)=>{
      const f=()=>feeds()[key];
      const data=createMemo(()=>summarize(f()?.res?.data||[],clock()));
      const ok=()=>!f()?.error && data().fresh;
      const raw=()=>data().last?.readings;
      return <section class="act-card" style={{"--ink":colors[i()]}}>
        <div class="act-row"><h3>{key.toUpperCase()}</h3><span class="act-chip" classList={{good:ok()}}>{f()?.error?"Gagal memuat":!f()?"Memuat":ok()?"Aktif":data().last?"Tertunda":"Menunggu"}</span></div>
        <div class="act-value">{fmt(raw()?.power," W",5)}</div>
        <div>{fmt(raw()?.voltage," V")} · {fmt(raw()?.current," mA",3)}</div>
        <p>{f()?.error || (data().last?"Terakhir diterima "+time(data().last.receivedAt):"Menunggu log hari ini")}</p>
        <Trend name={key} data={data().points} now={clock()}/>
        <div class="act-row"><span>Estimasi 5 detik lagi</span><b>{ok()?fmt(data().estimate," W",5):"—"}</b></div>
        <p>{!ok()?"Estimasi menunggu data baru.":data().alert?"Perubahan daya tidak biasa. Periksa beban dan sensor.":data().transition?"Daya berubah antara nol dan berbeban. Menunggu kondisi stabil.":data().estimate===null?"Perlu 10 sampel berdekatan dalam 1 menit.":"Tidak ada lonjakan pada sampel terakhir."}</p>
      </section>;
    }}</For></div>
    <section class="act-card">
      <div class="act-row"><h3>Smartgrid · keluaran HMI</h3><span>{active()?"Data aktif · "+time(feed().at-grid().ageMs)+" WIB":feed()?.error||"Menunggu data baru"}</span></div>
      <div style="overflow-x:auto"><table><thead><tr><th>Sumber</th><th>Status</th><th>Keluar</th><th>Arus</th><th>Daya</th><th>Efisiensi HMI</th></tr></thead>
        <tbody><For each={plants}>{key=>{
          const s=()=>sources().find(v=>v.key===key);
          return <tr><th>{key.toUpperCase()}</th><td>{["OFF","ON","Gangguan"][s()?.status]||"—"}</td><td>{fmt(s()?.vout," V")}</td><td>{fmt(Number.isFinite(s()?.iout)?s().iout*1000:null," mA",2)}</td><td>{fmt(s()?.power," W",5)}</td><td>{fmt(s()?.efficiency," %")}</td></tr>;
        }}</For></tbody></table></div>
      <p>{advice()}</p><a href="/smartgrid">Buka Smartgrid →</a>
    </section>
    <details class="act-card"><summary>Cara membaca data dan estimasi</summary>
      <p>Kartu menampilkan log terakhir masing-masing alat. Setelah 15 detik tanpa kiriman, nilainya ditandai tertunda. Garis terputus menandakan jeda lebih dari 11 detik. Tanda — berarti nilai tidak tersedia. Setiap grafik memakai skala sendiri.</p>
      <p>Estimasi statistik menggunakan rata-rata daya satu menit terakhir. Estimasi ditahan saat daya beralih ke atau dari nol sampai pembacaan stabil. Perubahan ditandai jika selisih dari rata-rata sebelumnya melebihi ketiga ambang sekaligus, yaitu 3 simpangan baku, 25% dari besar rata-rata, dan 0,1 W. Ini indikator awal, bukan diagnosis kerusakan.</p>
      <p>Smartgrid mengukur di titik berbeda. Efisiensi mengikuti laporan HMI. Halaman ini hanya membaca data dan tidak mengirim perintah.</p>
    </details>
  </div>;
}
