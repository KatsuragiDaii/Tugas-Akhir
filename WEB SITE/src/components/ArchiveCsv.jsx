import { createSignal, createEffect, onCleanup } from "solid-js";
import { db } from "~/lib/db";
import { smartgridApi } from "~/lib/smartgrid-api";
import { buildDeviceLogCsv, deviceLogTime } from "~/lib/device-log";

function gridCsv(rows) {
  const plants=["pltmh","plts","pltb"];
  const header=["Diterima server (WIB)","Waktu HMI asli","Target (V)",...plants.flatMap(k=>["Vin (V)","Vout (V)","Iout (mA)"].map(h=>k.toUpperCase()+" "+h))];
  return "\uFEFF"+[header,...rows.slice().reverse().map(r=>[
    deviceLogTime(r.received_ms)+"."+String(r.received_ms%1000).padStart(3,"0"),
    r.terminal_time,r.target_v,...plants.flatMap(k=>[r[k+"_vin"],r[k+"_vout"],r[k+"_ma"]])
  ])].map(line=>line.join(",")).join("\r\n")+"\r\n";
}

export default function ArchiveCsv(props){
  const [busy,setBusy]=createSignal(false),[note,setNote]=createSignal("");
  let job;
  createEffect(()=>{props.token;props.plant;onCleanup(()=>job?.abort())});
  async function download(){
    if(busy()||!props.token)return;
    const plant=props.plant,token=props.token,grid=plant==="smartgrid";
    job=new AbortController();
    const signal=job.signal;
    setBusy(true);setNote("Menyiapkan CSV…");
    try{
      const parts=[];
      let before,header,total=0;
      do{
        const result=grid
          ? await smartgridApi.log(token,new URLSearchParams({all:"1",export:"1",...(before?{before}:{})}),signal)
          : await db.log.devicePage({token,plant,date:"all",before,limit:200,signal});
        if(signal.aborted)return;
        const rows=grid?result.rows:result.data;
        const next=grid?result.next:result.meta.nextBefore;
        if(next!=null&&(!rows.length||!Number.isSafeInteger(next)||next<=0||(before&&next>=before)))throw Error("Urutan log tidak valid.");
        if(rows.length){
          const csv=grid?gridCsv(rows):buildDeviceLogCsv(props.parameters,rows);
          const start=csv.indexOf("\r\n")+2;
          header=csv.slice(0,start);
          parts.push({body:csv.slice(start),length:rows.length});
          total+=rows.length;
          setNote(total+" baris dimuat…");
        }
        before=next;
      }while(before!=null);
      if(!total){setNote("Belum ada log tersimpan.");return}
      let offset=0;
      const chunks=parts.reverse().map(p=>{
        const body=grid?p.body:p.body.replace(/^(\d+),/gm,(_,n)=>String(offset+Number(n))+",");
        offset+=p.length;
        return new Blob([body]);
      });
      const link=document.createElement("a");
      const url=URL.createObjectURL(new Blob([header,...chunks],{type:"text/csv;charset=utf-8"}));
      link.href=url;link.download=plant+"-semua-tanggal.csv";
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      setNote(total+" baris · semua tanggal WIB");
    }catch(e){if(!signal.aborted)setNote(e.message)}
    finally{setBusy(false)}
  }
  return <div class="flex flex-wrap items-center gap-2">
    <button type="button" class={props.buttonClass} disabled={!props.token||busy()} onClick={download}>{busy()?"Mengunduh…":"Unduh semua tanggal (CSV)"}</button>
    <small role="status">{note()}</small>
  </div>
}
