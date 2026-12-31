import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { UseAuthCtx } from '~/context/auth.context';
import { db } from '~/lib/db';
import { deviceLogDate, deviceLogTime, fetchDeviceLogDay } from '~/lib/device-log';
import { ANALYTIC_PLANTS, analyzeCurve, parseCurveCsv, exportCurveCsv, saveAnalyticFile, analyticNumber as fmt } from '~/lib/energy-analytics';
import CurveChart from './CurveChart';

export default function CurveLab() {
  const {auth}=UseAuthCtx();
  const [plant,setPlant]=createSignal('plts'),[date,setDate]=createSignal(deviceLogDate());
  const [datasets,setDatasets]=createSignal({}),[busy,setBusy]=createSignal(false),[error,setError]=createSignal(''),[progress,setProgress]=createSignal(0);
  const [kind,setKind]=createSignal('operating'),[stable,setStable]=createSignal(false),[location,setLocation]=createSignal('unknown'),[page,setPage]=createSignal(0);
  let active, requestId=0, mounted=true;
  onCleanup(()=>{mounted=false;requestId++;active?.abort();});
  const dataset=()=>datasets()[plant()];
  const options=()=>({plant:plant(),kind:kind(),stable:stable(),location:location()});
  const analysis=createMemo(()=>analyzeCurve(dataset()?.rows ?? [],options()));
  const resetContext=()=>{setKind('operating');setStable(false);setLocation('unknown');setPage(0);};
  const cancel=()=>{requestId++;active?.abort();setBusy(false);setError('');};
  const selectPlant=id=>{cancel();setPlant(id);resetContext();};
  async function loadLogs() {
    cancel(); active=new AbortController(); const id=++requestId, selected=plant(), day=date();
    setBusy(true);setProgress(0);
    try {
      const records=await fetchDeviceLogDay(p=>db.log.devicePage(p),{token:auth().token,plant:selected,date:day,signal:active.signal},n=>{if(id===requestId)setProgress(n);});
      if(!mounted||id!==requestId)return;
      setDatasets(all=>({...all,[selected]:{rows:records.map(r=>({voltage:r.readings?.voltage,current:Number.isFinite(r.readings?.current)?r.readings.current/1000:null,time:r.recordedAt})),source:`Log alat ${selected.toUpperCase()} · ${day} WIB`,loadedAt:Date.now(),type:'log'}}));
      resetContext();
    } catch(e) {if(mounted&&id===requestId&&!active.signal.aborted)setError(e.message);}
    finally {if(mounted&&id===requestId)setBusy(false);}
  }
  async function importCsv(file) {
    if(!file)return;
    cancel(); const id=++requestId, selected=plant();setBusy(true);
    try {
      if(file.size>5*1024*1024)throw new Error('Ukuran CSV maksimum 5 MB.');
      const rows=parseCurveCsv(await file.text());
      if(!mounted||id!==requestId)return;
      setDatasets(all=>({...all,[selected]:{rows,source:`CSV pengguna · ${file.name.slice(0,120)}`,loadedAt:Date.now(),type:'csv'}}));resetContext();
    } catch(e){if(mounted&&id===requestId)setError(e.message);}
    finally {if(mounted&&id===requestId)setBusy(false);}
  }
  const exportData=()=>saveAnalyticFile(exportCurveCsv(analysis(),dataset().source,options()),`${plant()}-analisis-iv-pv.csv`,'text/csv;charset=utf-8');
  const exportReport=()=>saveAnalyticFile(JSON.stringify({schemaVersion:1,engine:'Analisis lokal: statistik dan aturan; tanpa model AI eksternal',createdAt:new Date().toISOString(),source:dataset().source,loadedAt:dataset().loadedAt,options:options(),analysis:analysis()},null,2),`${plant()}-laporan-analisis.json`,'application/json');
  return <div class="ea-stack">
    <section class="ea-card"><div class="ea-section-title"><div><span class="ea-eyebrow">DATA PENGUKURAN</span><h2>Karakteristik pembangkit</h2><p>Pilih pembangkit, lalu muat log 5 detik atau CSV hasil pengujian.</p></div>
      <div class="ea-segment" role="group" aria-label="Pembangkit analisis"><For each={ANALYTIC_PLANTS}>{id=><button type="button" aria-pressed={plant()===id} onClick={()=>selectPlant(id)}>{id.toUpperCase()}<Show when={datasets()[id]}><span class="ea-data-dot" aria-label="data tersedia"/></Show></button>}</For></div></div>
      <div class="ea-data-controls"><label>Tanggal log (WIB)<input type="date" value={date()} onInput={e=>{cancel();setDate(e.currentTarget.value);}}/></label>
        <button type="button" class="ea-primary" disabled={busy()||!date()} onClick={loadLogs}>{busy()?'Memuat…':'Muat log alat'}</button>
        <label class="ea-file">Impor CSV<input type="file" accept=".csv,text/csv" disabled={busy()} onChange={e=>{void importCsv(e.currentTarget.files?.[0]);e.currentTarget.value='';}}/></label>
        <button type="button" class="ea-secondary" onClick={()=>saveAnalyticFile('voltage,current\r\n','template-kurva-iv.csv','text/csv;charset=utf-8')}>Unduh template CSV</button>
      </div>
      <p class="ea-help">CSV: kolom voltage (V) dan current (A) atau current (mA), pemisah koma atau titik koma; maksimum 5 MB/18.000 baris. Daya dihitung ulang sebagai V × I. File diproses di browser.</p>
      <Show when={busy()}><p role="status">Membaca data… {progress()} baris log diterima. <button class="ea-text-button" onClick={cancel}>Batalkan</button></p></Show>
      <Show when={error()}><p role="alert" class="ea-error">{error()} <Show when={dataset()}>Data sebelumnya tetap ditampilkan.</Show></p></Show>
      <Show when={dataset()}><div class="ea-provenance"><strong>{dataset().source}</strong><span>Dimuat {deviceLogTime(dataset().loadedAt)} WIB · {analysis().count}/{analysis().total} baris valid</span></div></Show>
      <div class="ea-context"><label>Jenis data<select value={kind()} onChange={e=>{setKind(e.currentTarget.value);setStable(false);}}><option value="operating">Titik operasi / log biasa</option><option value="sweep">Sapuan beban terkontrol</option></select></label>
        <label>Titik ukur<select value={location()} onChange={e=>setLocation(e.currentTarget.value)}><option value="unknown">Belum dikonfirmasi</option><option value="generator">Keluaran pembangkit sebelum konverter</option><option value="converter">Keluaran konverter</option></select></label>
        <label class="ea-check"><input type="checkbox" checked={stable()} disabled={kind()!=='sweep'} onChange={e=>setStable(e.currentTarget.checked)}/>Saya memastikan kondisi sumber tetap selama satu sapuan.</label></div>
      <p class="ea-help">PLTS: cahaya dan suhu panel. PLTB: angin/putaran. PLTMH: debit, head, dan jenis turbin. Pernyataan ini berasal dari pengguna; log biasa tidak otomatis menjadi pengujian karakteristik.</p>
    </section>
    <div class="ea-metrics"><div><span>Titik valid</span><strong>{analysis().count}</strong><small>{analysis().uniqueVoltages} tegangan berbeda</small></div><div><span>Daya tertinggi teramati</span><strong>{fmt(analysis().peak?.power)} <small>W</small></strong><small>{analysis().qualifiedSweep?'Puncak pada sapuan terukur':'Puncak pada data operasi'}</small></div><div><span>Tegangan pada puncak daya</span><strong>{fmt(analysis().peak?.voltage)} <small>V</small></strong></div><div><span>Arus pada puncak daya</span><strong>{fmt(analysis().peak?.current)} <small>A</small></strong></div></div>
    <div class="ea-chart-grid"><CurveChart analysis={analysis()} metric="current"/><CurveChart analysis={analysis()} metric="power"/></div>
    <section class="ea-card ea-findings"><div><span class="ea-eyebrow">ANALISIS LOKAL</span><h2>Temuan dan langkah berikutnya</h2><p>Statistik pengukuran dan aturan analisis yang dapat diperiksa; tidak memakai model AI terlatih.</p></div>
      <ul><For each={analysis().insights}>{text=><li>{text}</li>}</For></ul>
      <Show when={plant()==='plts'}><div class="ea-pv-values"><span>Isc terukur <strong>{fmt(analysis().isc)} A</strong></span><span>Voc terukur <strong>{fmt(analysis().voc)} V</strong></span><span>Fill factor <strong>{fmt(analysis().fillFactor===null?null:analysis().fillFactor*100)} %</strong></span></div><p class="ea-help">Parameter PV hanya untuk sapuan stabil pada panel. Isc memerlukan titik V=0; Voc memerlukan titik I=0. Nilai yang tidak dapat dibuktikan tetap —.</p></Show>
      <div class="ea-actions"><button class="ea-secondary" disabled={!analysis().count} onClick={exportData}>Unduh titik I–V/P–V</button><button class="ea-primary" disabled={!analysis().count} onClick={exportReport}>Unduh laporan analisis</button></div>
    </section>
    <Show when={analysis().count}><details class="ea-card"><summary>Periksa titik pengukuran ({analysis().count} baris)</summary><div class="ea-table-scroll"><table><thead><tr><th>Baris asal</th><th>Tegangan (V)</th><th>Arus (A)</th><th>Daya (W)</th></tr></thead><tbody><For each={analysis().points.slice(page()*50,(page()+1)*50)}>{p=><tr><td>{p.row}</td><td>{fmt(p.voltage,4)}</td><td>{fmt(p.current,4)}</td><td>{fmt(p.power,4)}</td></tr>}</For></tbody></table></div><div class="ea-actions"><button disabled={page()===0} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><span>Halaman {page()+1} / {Math.ceil(analysis().count/50)}</span><button disabled={(page()+1)*50>=analysis().count} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></div></details></Show>
  </div>;
}
