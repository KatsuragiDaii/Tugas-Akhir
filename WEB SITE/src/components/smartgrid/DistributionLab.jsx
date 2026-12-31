import { createMemo, createSignal, For, Show } from 'solid-js';
import SourceReadings from './SourceReadings';
import DistributionScene from './DistributionScene';
import { DESTINATIONS, SOURCE_NODES, GRID_METRICS, emptyDistributionPlan, togglePlannedSource, readDistribution, distributionIsLive, captureDistribution, distributionCsv } from '~/lib/distribution-grid';
import { formatGridValue as fmt, gridStatus, gridTime } from '~/lib/smartgrid';
import './generator-grid.css';
import './distribution-grid.css';

export default function DistributionLab(props) {
  const [plan,setPlan] = createSignal(emptyDistributionPlan()), [cluster,setCluster] = createSignal('A');
  const [metric,setMetric] = createSignal('vout'), [selected,setSelected] = createSignal('plts');
  const [records,setRecords] = createSignal([]), [label,setLabel] = createSignal(''), [notice,setNotice] = createSignal('');
  const result = createMemo(() => readDistribution(props.state,props.elapsedMs,props.error,metric()));
  const reading = key => result().nodes.find(node => node.id === key);
  const liveNow = () => distributionIsLive(props.state,Date.now()-props.fetchedAt,props.error);
  function toggle(id,key) { if (liveNow()) setPlan(current => togglePlannedSource(current,id,key)); }
  function record() {
    if (records().length >= 30) return;
    try {
      const entry = captureDistribution(props.state,plan(),Date.now()-props.fetchedAt,props.error,label().trim() || `Pengukuran ${records().length+1}`);
      setRecords(rows => [...rows,entry]); setLabel(''); setNotice('Pengukuran sumber dan rencana cluster dicatat.');
    } catch (e) { setNotice(e.message); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([distributionCsv(records())],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'smart-grid-sumber-dan-rencana-cluster.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  const planNames = id => SOURCE_NODES.filter(s => plan()[id].includes(s.id)).map(s => s.name).join(' + ') || 'Belum dipilih';
  return <section class="gg-lab" aria-labelledby="distribution-title">
    <div class="sg-measurement-heading">
      <h2 id="distribution-title">Pengukuran pembangkit</h2>
      <p>Status mengikuti HMI. Tegangan tetap ditampilkan saat sumber OFF.</p>
    </div>
    <SourceReadings result={result()} selected={selected()} onSelect={setSelected} canControl={props.canControl} onReset={props.onReset} />
    <div class="gg-heading"><div><span class="sg-eyebrow">PRAKTIKUM DISTRIBUSI</span><h2>Sumber menuju Cluster A–C</h2><p>Pilih satu atau beberapa sumber untuk setiap cluster. Rencana ini belum mengubah sambungan alat.</p></div>
      <div class="sg-tabs" role="group" aria-label="Parameter heatmap"><For each={GRID_METRICS}>{item =>
        <button type="button" title={item.title} aria-pressed={metric() === item.key} classList={{ 'is-selected': metric() === item.key }} onClick={() => setMetric(item.key)}>{item.label}</button>
      }</For></div></div>
    <div class="gg-visual"><DistributionScene result={result()} selected={selected()} plan={plan()} cluster={cluster()} onSelect={setSelected} onSelectCluster={setCluster}/>
      <div class="gg-legend"><div><strong>Heatmap {result().parameter.title} ({result().unit})</strong><span>Abu-abu untuk sumber OFF atau tanpa pengukuran</span></div>
        <div class="gg-gradient"/><div class="gg-ticks"><For each={[0,.25,.5,.75,1]}>{f => <span>{fmt(f*result().maximum,result().parameter.digits)}{f === 1 ? ` ${result().unit}` : ''}</span>}</For></div>
        <p>Warna menunjukkan pengukuran pada sumber. Garis putus-putus menandai rencana penyaluran ke cluster.</p></div>
    </div>
    <div class="dg-plan-notice"><strong>Rencana praktikum · belum diterapkan ke alat</strong><p>Sakelar sumber ke cluster belum dapat dikendalikan melalui ESP32/HMI. Pilihan di bawah hanya mengubah rancangan pada halaman ini.</p></div>
    <div class="dg-clusters"><For each={DESTINATIONS}>{id => <article class={`dg-cluster ${cluster() === id ? 'is-selected' : ''}`} aria-label={`Rencana Cluster ${id}`}>
      <button type="button" class="dg-cluster-heading" onClick={() => setCluster(id)} aria-pressed={cluster() === id}><h3>Cluster {id}</h3><span>{plan()[id].length} sumber dipilih</span></button>
      <fieldset disabled={!result().live}><legend>Pilih sumber untuk Cluster {id}</legend><For each={SOURCE_NODES}>{source => <label class="dg-source-option">
        <input type="checkbox" checked={plan()[id].includes(source.id)} onChange={e => { toggle(id,source.id); e.currentTarget.checked = plan()[id].includes(source.id); }} aria-label={`Rencana ${source.name} untuk Cluster ${id}`}/>
        <strong>{source.name}</strong><span>{gridStatus(reading(source.id).status)}</span>
      </label>}</For></fieldset>
      <p class="dg-plan-summary">{planNames(id)}</p>
      <div class="dg-cluster-readings"><span>Tegangan cluster <strong>— V</strong></span><span>Arus cluster <strong>— A</strong></span></div>
      <p class="dg-missing">Pengukuran per cluster belum tersedia pada data alat.</p>
    </article>}</For></div>
    <Show when={!result().live}><p class="sg-notice">Pemilihan rencana menunggu telemetri sumber aktif. Pilihan sebelumnya tetap tersimpan selama halaman ini dibuka.</p></Show>
    <section class="sg-card" aria-labelledby="dg-record-title"><div class="sg-section-heading"><div><h2 id="dg-record-title">Catatan praktikum</h2><p>Pengukuran tiga sumber dan pilihan rencana Cluster A–C · maksimum 30 catatan per sesi</p></div><button type="button" class="sg-secondary" disabled={!records().length} onClick={download}>Unduh CSV pengukuran</button></div>
      <form class="gg-record-form" onSubmit={e => { e.preventDefault(); record(); }}><label for="dg-label">Nama pengukuran</label><input id="dg-label" value={label()} maxLength="80" onInput={e => setLabel(e.currentTarget.value)} placeholder="Contoh: A memakai PLTMH + PLTB"/>
        <button class="sg-primary" type="submit" disabled={!result().live || records().length >= 30}>Catat pengukuran</button></form>
      <Show when={notice()}><p role="status" class="gg-record-notice">{notice()}</p></Show>
      <p class="gg-record-notice">Nilai yang belum tersedia ditandai — dan kosong di CSV. Rencana cluster tidak dicatat sebagai status sambungan alat.</p>
      <Show when={records().length}><div class="sg-table-scroll sg-records" tabindex="0" aria-label="Catatan pengukuran sumber dan rencana cluster"><table><thead><tr><th>Pengukuran</th><th>Waktu HMI</th><th>Server · WIB</th><th>Target (V)</th><For each={SOURCE_NODES}>{source => <th>{source.name} · Vin / Vout / Iout</th>}</For><th>Rencana sumber</th></tr></thead>
        <tbody><For each={records()}>{entry => <tr><th>{entry.label}</th><td>{entry.terminalTime ?? '—'}</td><td>{gridTime(entry.receivedAt)}</td><td>{fmt(entry.targetVoltage)}</td><For each={entry.sources}>{source => <td>{fmt(source.vin)} / {fmt(source.vout)} / {fmt(source.iout,3)}</td>}</For><td>{DESTINATIONS.map(id => `${id}: ${entry.plan[id].map(key => SOURCE_NODES.find(s => s.id === key).name).join(' + ') || '—'}`).join('; ')}</td></tr>}</For></tbody></table></div></Show>
    </section>
  </section>;
}
