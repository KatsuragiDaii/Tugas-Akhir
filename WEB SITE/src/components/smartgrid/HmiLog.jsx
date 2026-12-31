import ArchiveCsv from "~/components/ArchiveCsv";
import {createSignal,createEffect,createMemo,For,Show,onCleanup} from 'solid-js';
import {registerRows,REGISTER_GROUPS} from '~/lib/grid-registers';
import {deviceLogDate,deviceLogTime} from '~/lib/device-log';
import {smartgridApi} from '~/lib/smartgrid-api';
import {saveAnalyticFile} from '~/lib/energy-analytics';
import './HmiLog.css';

const sources=REGISTER_GROUPS.slice(1);
const keys=sources.flatMap(s=>['vin','vout','ma'].map(k=>s.name.toLowerCase()+'_'+k));
const headers=['Vin (V)','Vout (V)','Iout (mA)'];
const labels=['Tegangan masuk','Tegangan keluar','Arus keluar','Efisiensi','Status','Kp','Ki','Kd','Proteksi tegangan','Proteksi arus'];
const globals=['Target tegangan','Reset gangguan','Sumber kelebihan beban','Saran donor'];
const stamp=t=>deviceLogTime(t)+'.'+String(t%1000).padStart(3,'0');
const get=(token,date,before,signal,full=false)=>smartgridApi.log(token,new URLSearchParams({date,...(before?{before}:{}),export:full?'1':'0'}),signal);
export default function HmiLog(props){
  const [date,setDate]=createSignal(deviceLogDate()),[pages,setPages]=createSignal([null]);
  const [page,setPage]=createSignal({rows:[]}),[error,setError]=createSignal(''),[busy,setBusy]=createSignal(false);
  const [exporting,setExport]=createSignal(false),[notice,setNotice]=createSignal('');
  const [raw,setRaw]=createSignal(false),[refresh,bump]=createSignal(0);
  const groups=createMemo(()=>REGISTER_GROUPS.map(g=>registerRows(props.snapshot,g.id)));
  function cell(r){
    if(raw())return r.raw??'—';
    if(/_(IOUT|OCP)$/.test(r.name)&&r.raw!=null)return Number(r.raw)+' mA';
    return r.display;
  }
  function change(v){setDate(v);setPages([null]);setNotice('')}
  let download;
  createEffect(()=>{
    const token=props.token,day=date(),cursor=pages().at(-1);
    refresh();
    const controller=new AbortController();
    let loading=false;
    setPage({rows:[]});setError('');setBusy(false);
    if(!day||!token)return;
    async function load(){
      if(loading)return;
      loading=true;setBusy(true);
      try{
        const result=await get(token,day,cursor,controller.signal);
        if(!controller.signal.aborted){setPage(result);setError('')}
      }catch(e){if(!controller.signal.aborted)setError(e.message)}
      finally{loading=false;if(!controller.signal.aborted)setBusy(false)}
    }
    load();
    const timer=setInterval(()=>{if(!cursor&&day===deviceLogDate())load()},5000);
    onCleanup(()=>{clearInterval(timer);controller.abort()});
  });
  createEffect(()=>{props.token;onCleanup(()=>download?.abort())});
  async function csv(){
    if(exporting())return;
    const day=date(),token=props.token;
    download=new AbortController();setExport(true);setNotice('');
    try{
      const rows=[];let before;
      do{
        const p=await get(token,day,before,download.signal,true);
        if(p.next && before && p.next>=before)throw Error('Urutan log tidak valid.');
        rows.push(...p.rows);before=p.next;
      }while(before);
      if(!rows.length)throw Error('Tidak ada data untuk tanggal ini.');
      const lines=[['Diterima server (WIB)','Waktu HMI asli','Target (V)',...sources.flatMap(s=>headers.map(h=>s.name+' '+h))],
        ...rows.reverse().map(r=>[stamp(r.received_ms),r.terminal_time,r.target_v,...keys.map(k=>r[k])])];
      saveAnalyticFile('\uFEFF'+lines.map(line=>line.join(',')).join('\r\n')+'\r\n','smartgrid-VI-'+day+'.csv','text/csv;charset=utf-8');
      setNotice(rows.length+' baris diekspor.');
    }catch(e){setNotice(e.message)}finally{setExport(false)}
  }
  return <div class="hmi-box">
    <section class="sg-card">
      <div class="hmi-bar"><h2>Log tegangan dan arus</h2>
        <label>Tanggal WIB <input type="date" value={date()} disabled={exporting()} onChange={e=>change(e.currentTarget.value)}/></label>
        <button disabled={exporting()} onClick={()=>change(deviceLogDate())}>Hari ini</button>
        <button disabled={busy()} onClick={()=>bump(n=>n+1)}>Muat ulang</button>
        <button class="hmi-export" disabled={exporting()||!page().rows.length} onClick={csv}>{exporting()?'Menyiapkan…':'Unduh CSV harian'}</button>
        <ArchiveCsv plant="smartgrid" token={props.token} buttonClass="hmi-export"/>
      </div>
      <p>Setiap paket HMI valid disimpan otomatis. Halaman pertama diperbarui tiap 5 detik untuk hari ini. Geser tabel untuk melihat semua sumber.</p>
      <p role="status">{error()||notice()}{page().failure?' Penyimpanan terakhir gagal. Periksa MySQL.':''}</p>
      <div class="hmi-scroll" tabindex="0"><table aria-label="Log V dan I Smartgrid"><thead>
        <tr><th rowspan="2">Server (WIB)</th><th rowspan="2">Target (V)</th><For each={sources}>{s=><th colspan="3">{s.name}</th>}</For><th rowspan="2">Waktu HMI asli</th></tr>
        <tr><For each={sources}>{()=> <For each={headers}>{h=><th>{h}</th>}</For>}</For></tr>
      </thead><tbody><For each={page().rows} fallback={<tr><td colspan="12">{busy()?'Memuat…':error()?'Log tidak tersedia':'Belum ada paket tersimpan pada tanggal ini.'}</td></tr>}>{r=>
        <tr><td>{stamp(r.received_ms).slice(11)}</td><td>{r.target_v??'—'}</td><For each={keys}>{k=><td>{r[k]??'—'}</td>}</For><td>{r.terminal_time||'—'}</td></tr>
      }</For></tbody></table></div>
      <div class="hmi-bar"><button disabled={pages().length===1||busy()} onClick={()=>setPages(a=>a.slice(0,-1))}>Lebih baru</button>Halaman {pages().length}
        <button disabled={!page().next||busy()} onClick={()=>setPages(a=>[...a,page().next])}>Lebih lama</button></div>
    </section>
    <section class="sg-card">
      <div class="hmi-bar"><h2>Nilai MQTT · Smartgrid</h2><button aria-pressed={raw()} onClick={()=>setRaw(v=>!v)}>{raw()?'Tampilkan satuan':'Lihat nilai mentah'}</button></div>
      <p>{props.live?'Aktif':props.snapshot?'Data terakhir · tertunda':'Menunggu paket'} · {groups().flat().filter(r=>r.raw!=null).length}/34 register · QoS {props.snapshot?.qos??'—'} · Grup {props.snapshot?.groupName||'—'} · Waktu HMI {props.snapshot?.terminalTime||'—'}</p>
      <div class="hmi-global"><For each={globals}>{(label,i)=><div>{label}<strong>{cell(groups()[0][i()])}</strong><small>{groups()[0][i()].name}</small></div>}</For></div>
      <div class="hmi-scroll"><table aria-label="Register HMI per pembangkit"><thead><tr><th>Parameter</th><For each={sources}>{s=><th>{s.name}</th>}</For></tr></thead>
      <tbody><For each={labels}>{(label,i)=><tr><th>{label}</th><For each={sources}>{(s,j)=>{
        const reg=()=>groups()[j()+1][i()];
        return <td>{cell(reg())}<Show when={raw()}><small>{reg().name}</small></Show></td>
      }}</For></tr>}</For></tbody></table></div>
      <p>— berarti register tidak dikirim. Nilai nol tetap ditampilkan. Waktu HMI mengikuti jam perangkat.</p>
    </section>
  </div>
}
