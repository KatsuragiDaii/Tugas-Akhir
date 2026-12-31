import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { UseAuthCtx } from '~/context/auth.context';
import { smartgridApi } from '~/lib/smartgrid-api';
import { readDistribution } from '~/lib/distribution-grid';
import { deviceLogTime } from '~/lib/device-log';
import { ANALYTIC_PLANTS, analyticNumber as fmt, saveAnalyticFile } from '~/lib/energy-analytics';
import { CLUSTERS, initialEnergyScenario, solveEnergyScenario } from '~/lib/energy-scenarios';

export default function ScenarioLab() {
  const {auth}=UseAuthCtx();
  const [input,setInput]=createSignal(initialEnergyScenario()),[saved,setSaved]=createSignal([]);
  const [loading,setLoading]=createSignal(false),[notice,setNotice]=createSignal(''),[error,setError]=createSignal('');
  const result=createMemo(()=>solveEnergyScenario(input()));
  let controller, mounted=true;
  onCleanup(()=>{mounted=false;controller?.abort();});
  const field=(key,value)=>setInput(s=>({...s,[key]:value}));
  const source=(id,key,value)=>setInput(s=>({...s,sources:{...s.sources,[id]:{...s.sources[id],[key]:value,...(key==='watts'?{origin:'manual'}:{})}}}));
  const cluster=(id,key,value)=>setInput(s=>({...s,clusters:s.clusters.map(c=>c.id===id?{...c,[key]:value}:c)}));
  const selectSource=(c,id)=>cluster(c.id,'sources',c.sources.includes(id)?c.sources.filter(s=>s!==id):[...c.sources,id]);
  function preset(key) {
    const factors=key==='solar-low'?{plts:40,pltmh:100,pltb:100}:key==='wind-off'?{plts:100,pltmh:100,pltb:0}:{plts:100,pltmh:100,pltb:100};
    setInput(s=>({...s,name:key==='solar-low'?'PLTS turun 60%':key==='wind-off'?'PLTB tidak tersedia':'Kondisi acuan',sources:Object.fromEntries(ANALYTIC_PLANTS.map(id=>[id,{...s.sources[id],factor:factors[id]}]))}));
  }
  async function loadReference() {
    if(loading())return;
    setLoading(true);setError('');setNotice('');controller=new AbortController();
    try {
      const requestedAt=Date.now(), state=await smartgridApi.state(auth().token,controller.signal);
      if(!mounted)return;
      const readings=readDistribution(state,Date.now()-requestedAt);
      if(!readings.live)throw new Error('Acuan belum dapat diambil: telemetri Smart Grid tidak aktif atau sudah kedaluwarsa. Isikan asumsi daya secara manual.');
      const time=state.grid.snapshot.receivedAt;
      setInput(s=>({...s,sources:Object.fromEntries(ANALYTIC_PLANTS.map(id=>{
        const n=readings.nodes.find(n=>n.key===id);
        const off=n && [0,2].includes(n.status);
        const watts=off?0:n?.status===1&&n.vout!==null&&n.iout!==null?n.vout*n.iout:'';
        return [id,{...s.sources[id],watts,origin:off?`${n.status===0?'OFF':'FAULT'} pada ${deviceLogTime(time)} WIB`:watts===''?'V/I belum lengkap':`Snapshot V×I · ${deviceLogTime(time)} WIB`}];
      }))}));
      setNotice('Snapshot dipakai sebagai acuan skenario, bukan kapasitas maksimum atau jaminan daya tersedia. Lengkapi daya yang kosong. Perubahan skenario tidak mengirim perintah ke alat.');
    }catch(e){if(mounted&&!controller.signal.aborted)setError(e.message);}
    finally{if(mounted)setLoading(false);}
  }
  function capture() {
    if(!result().valid||saved().length>=6)return;
    const snapshot=JSON.parse(JSON.stringify({createdAt:new Date().toISOString(),input:input(),result:result()}));
    setSaved(rows=>[...rows,snapshot]);setNotice('Skenario disimpan dalam sesi halaman. Unduh perbandingan sebelum menutup halaman.');
  }
  const download=()=>saveAnalyticFile(JSON.stringify({schemaVersion:1,engine:'Alokasi max-flow berprioritas; perhitungan lokal',planningOnly:true,assumptions:['Daya konstan sepanjang durasi','Cadangan tidak dialokasikan','Tanpa baterai, rugi konversi, dan validasi kelistrikan','Snapshot V×I bukan kapasitas maksimum sumber'],...JSON.parse(JSON.stringify({input:input(),result:result()}))},null,2),'rencana-energi.json','application/json');
  return <div class="ea-stack">
    <section class="ea-card"><div class="ea-section-title"><div><span class="ea-eyebrow">PERENCANAAN PRAKTIKUM</span><h2>Bangun skenario energi</h2><p>Uji neraca daya dan energi dengan asumsi yang bisa Anda ubah.</p></div><span class="ea-badge">Rencana saja</span></div>
      <div class="ea-presets" role="group" aria-label="Preset skenario"><button onClick={()=>preset('normal')}>Kondisi acuan</button><button onClick={()=>preset('solar-low')}>PLTS turun 60%</button><button onClick={()=>preset('wind-off')}>PLTB tidak tersedia</button></div>
      <div class="ea-form-grid"><label>Nama skenario<input value={input().name} maxlength="80" onInput={e=>field('name',e.currentTarget.value)}/></label><label>Durasi (jam)<input type="number" min="0.016667" max="168" step="any" value={input().hours} onInput={e=>field('hours',e.currentTarget.value)}/></label><label>Tegangan rencana (V)<input type="number" min="5" max="24" step="0.1" value={input().voltage} onInput={e=>field('voltage',e.currentTarget.value)}/></label><label>Cadangan daya (%)<input type="number" min="0" max="50" value={input().reserve} onInput={e=>field('reserve',e.currentTarget.value)}/></label></div>
      <p class="ea-help">Tegangan hanya dicatat sebagai asumsi rencana. Energi = daya konstan × durasi. Belum memodelkan baterai, rugi konversi, batas kabel/konverter, atau kelayakan penyambungan sumber.</p>
    </section>
    <section class="ea-card"><div class="ea-section-title"><div><h2>Acuan daya pembangkit</h2><p>Isi asumsi daya atau ambil satu snapshot V×I dari Smart Grid.</p></div><button class="ea-secondary" disabled={loading()} onClick={loadReference}>{loading()?'Mengambil data…':'Ambil acuan alat'}</button></div>
      <Show when={error()}><p class="ea-error" role="alert">{error()}</p></Show><Show when={notice()}><p class="ea-notice" role="status">{notice()}</p></Show>
      <div class="ea-source-grid"><For each={ANALYTIC_PLANTS}>{id=><div class={`ea-source ea-source-${id}`}><h3>{id.toUpperCase()}</h3><label>Acuan daya {id.toUpperCase()} (W)<input type="number" min="0" max="100000" step="any" placeholder="Isi daya acuan" value={input().sources[id].watts} disabled={loading()} onInput={e=>source(id,'watts',e.currentTarget.value)}/></label><label>Ketersediaan {id.toUpperCase()} (%)<input type="number" min="0" max="100" value={input().sources[id].factor} onInput={e=>source(id,'factor',e.currentTarget.value)}/></label><small>{input().sources[id].origin==='manual'?'Asumsi manual pengguna':input().sources[id].origin}</small></div>}</For></div>
      <p class="ea-help">Ketersediaan mengalikan daya acuan. Contoh 100 W × 40% = 40 W sebelum cadangan. Ini asumsi skenario, bukan hubungan langsung antara intensitas cahaya/kecepatan angin/debit dan daya.</p>
    </section>
    <section class="ea-card"><div class="ea-section-title"><div><h2>Kebutuhan dan prioritas cluster</h2><p>Angka prioritas lebih kecil dilayani dahulu. Pilihan sumber hanya membatasi rute pada perhitungan.</p></div></div>
      <div class="ea-source-grid"><For each={CLUSTERS}>{clusterId=>{const c=()=>input().clusters.find(c=>c.id===clusterId);return <div class="ea-cluster"><h3>Cluster {clusterId}</h3><label>Kebutuhan Cluster {clusterId} (W)<input type="number" min="0" max="100000" step="any" value={c().watts} onInput={e=>cluster(clusterId,'watts',e.currentTarget.value)}/></label><label>Prioritas Cluster {clusterId}<select value={c().priority} onChange={e=>cluster(clusterId,'priority',Number(e.currentTarget.value))}><option value="1">1 · Utama</option><option value="2">2 · Menengah</option><option value="3">3 · Tambahan</option></select></label><fieldset><legend>Sumber Cluster {clusterId}</legend><For each={ANALYTIC_PLANTS}>{id=><label class="ea-check"><input type="checkbox" checked={c().sources.includes(id)} onChange={()=>selectSource(c(),id)}/>{id.toUpperCase()}</label>}</For></fieldset></div>;}}</For></div>
    </section>
    <Show when={result().valid} fallback={<section class="ea-card ea-errors" role="status"><h2>Lengkapi skenario</h2><ul><For each={result().errors}>{text=><li>{text}</li>}</For></ul></section>}>
      <section class="ea-card ea-scenario-result" aria-label="Hasil skenario"><div class="ea-section-title"><div><span class="ea-eyebrow">HASIL PERHITUNGAN LOKAL</span><h2>{result().name}</h2></div><span class={`ea-badge ${result().deficit>0?'ea-deficit':''}`}>{result().deficit>0?'Ada defisit':'Neraca terpenuhi'}</span></div>
        <div class="ea-metrics"><div><span>Daya dapat dialokasikan</span><strong>{fmt(result().supply)} <small>W</small></strong><small>Cadangan {fmt(result().reserved)} W</small></div><div><span>Kebutuhan</span><strong>{fmt(result().demand)} <small>W</small></strong><small>{fmt(result().demandKwh,4)} kWh / {fmt(result().hours)} jam</small></div><div><span>Energi terpenuhi</span><strong>{fmt(result().servedKwh,4)} <small>kWh</small></strong><small>{fmt(result().served)} W</small></div><div><span>Defisit energi</span><strong>{fmt(result().deficitKwh,4)} <small>kWh</small></strong><small>{fmt(result().deficit)} W</small></div></div>
        <div class="ea-energy-bars"><For each={result().clusters}>{c=><div><div><strong>Cluster {c.id}</strong><span>{fmt(c.served)} / {fmt(c.demand)} W · prioritas {c.priority}</span></div><meter min="0" max={Math.max(1,c.demand)} value={c.served} aria-label={`Pemenuhan Cluster ${c.id}`}/><small>Energi {fmt(c.energyKwh,4)} kWh · Kekurangan {fmt(c.deficit)} W</small></div>}</For></div>
        <div class="ea-table-scroll"><table><caption>Rencana alokasi daya (W) · tidak mengubah sakelar fisik</caption><thead><tr><th>Sumber</th><th>Cluster A</th><th>Cluster B</th><th>Cluster C</th><th>Tidak teralokasi*</th></tr></thead><tbody><For each={result().sources}>{s=><tr><th>{s.id.toUpperCase()}</th><For each={result().clusters}>{c=><td>{fmt(c.allocation[s.id])}</td>}</For><td>{fmt(s.unused)}</td></tr>}</For></tbody></table></div><p class="ea-help">*Di luar cadangan. Daya sumber dibagi antarcluster; tidak dijumlahkan berulang.</p>
        <ul class="ea-insight-list"><For each={result().insights}>{text=><li>{text}</li>}</For></ul>
        <div class="ea-actions"><button class="ea-primary" disabled={saved().length>=6} onClick={capture}>Simpan untuk perbandingan ({saved().length}/6)</button><button class="ea-secondary" onClick={download}>Unduh rencana energi</button></div>
      </section>
    </Show>
    <Show when={saved().length}><section class="ea-card"><div class="ea-section-title"><div><h2>Bandingkan skenario</h2><p>Salinan saat disimpan; perubahan formulir tidak mengubah hasil tersimpan. Hanya tersimpan selama halaman ini dibuka.</p></div><button class="ea-secondary" onClick={()=>saveAnalyticFile(JSON.stringify({schemaVersion:1,planningOnly:true,scenarios:saved()},null,2),'perbandingan-skenario-energi.json','application/json')}>Unduh perbandingan</button></div><div class="ea-table-scroll"><table><thead><tr><th>Skenario</th><th>Durasi (jam)</th><th>Kebutuhan (kWh)</th><th>Terpenuhi (kWh)</th><th>Defisit (kWh)</th><th>Aksi</th></tr></thead><tbody><For each={saved()}>{(row,i)=><tr><th>{row.result.name}</th><td>{fmt(row.result.hours)}</td><td>{fmt(row.result.demandKwh,4)}</td><td>{fmt(row.result.servedKwh,4)}</td><td>{fmt(row.result.deficitKwh,4)}</td><td><button onClick={()=>setSaved(rows=>rows.filter((_,index)=>index!==i()))} aria-label={`Hapus skenario ${row.result.name}`}>Hapus</button></td></tr>}</For></tbody></table></div></section></Show>
  </div>;
}
