import { createMemo, createSignal, For, Show } from 'solid-js';
import GeneratorGridScene from './GeneratorGridScene';
import { NavIcon } from '~/components/icons';
import { CLUSTER_IDS, GENERATOR_NODES, readGeneratorGrid, captureClusterMeasurement, generatorMeasurementsCsv, MAX_MEASUREMENTS } from '~/lib/generator-grid';
import { formatGridValue as fmt, gridTime, gridStatus } from '~/lib/smartgrid';
import './generator-grid.css';

export default function GeneratorGridLab(props) {
  const [metric, setMetric] = createSignal('vout');
  const [records, setRecords] = createSignal([]), [label, setLabel] = createSignal(''), [notice, setNotice] = createSignal('');
  const result = createMemo(() => readGeneratorGrid(props.state, props.elapsedMs, props.error, metric()));
  const selected = () => result().clusters.find(cluster => cluster.id === props.clusterId);
  const canRecord = () => selected()?.live && selected().nodes.every(node => node.available) && records().length < MAX_MEASUREMENTS;
  function record() {
    if (!canRecord()) return;
    try {
      const entry = captureClusterMeasurement(props.state, props.clusterId, Date.now() - props.fetchedAt, props.error,
        label().trim() || `Pengukuran ${records().length + 1}`);
      setRecords(previous => [...previous, entry]); setLabel(''); setNotice(`Pengukuran Cluster ${entry.cluster} dicatat.`);
    } catch (error) { setNotice(error.message); }
  }
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([generatorMeasurementsCsv(records())], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'smart-grid-tegangan-arus-cluster.csv';
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section class="gg-lab" aria-labelledby="gg-heading">
    <div class="gg-heading"><div><span class="sg-eyebrow">PEMBANGKIT TERHUBUNG</span><h2 id="gg-heading">3 cluster · 9 pembangkit</h2>
      <p>Setiap cluster berisi PLTS, PLTMH, dan PLTB dengan pembacaan dari ESP32 masing-masing.</p></div>
      <div class="sg-tabs" role="group" aria-label="Parameter heatmap">
        <button type="button" aria-pressed={metric() === 'vout'} class={metric() === 'vout' ? 'is-selected' : ''} onClick={() => setMetric('vout')}>Tegangan</button>
        <button type="button" aria-pressed={metric() === 'iout'} class={metric() === 'iout' ? 'is-selected' : ''} onClick={() => setMetric('iout')}>Arus</button>
      </div></div>
    <div class="gg-visual"><GeneratorGridScene result={result()} selected={props.selected} onSelect={props.onSelect} />
      <div class="gg-legend"><div><strong>Heatmap {metric() === 'vout' ? 'tegangan keluaran (V)' : 'arus keluaran (A)'}</strong><span>Abu-abu: OFF atau data tidak tersedia</span></div>
        <div class="gg-gradient" /><div class="gg-ticks"><For each={[0, 0.25, 0.5, 0.75, 1]}>{fraction => <span>{fmt(result().maximum * fraction, metric() === 'vout' ? 0 : 3)}{fraction === 1 ? ` ${result().unit}` : ''}</span>}</For></div>
        <p>{metric() === 'vout' ? 'Skala warna 0–24 V. Pembacaan di atas 24 V tetap ditampilkan apa adanya.' : 'Skala warna arus menyesuaikan nilai tertinggi yang terbaca, dengan rentang minimum 0–1 A.'} Warna menunjukkan pengukuran listrik, bukan suhu.</p>
      </div></div>
    <div class="gg-clusters"><For each={CLUSTER_IDS}>{id => {
      const cluster = () => result().clusters.find(item => item.id === id);
      return <article class={`gg-cluster ${props.clusterId === id ? 'is-selected' : ''}`} aria-label={`Pembacaan Cluster ${id}`}>
        <header><div><h3>Cluster {id}</h3><span>ESP32 {id}</span></div><span class={`sg-pill ${cluster().live ? 'sg-online' : 'sg-neutral'}`}>{cluster().connection}</span></header>
        <For each={GENERATOR_NODES.filter(item => item.cluster === id)}>{definition => {
          const node = () => cluster().nodes.find(item => item.id === definition.id);
          return <div class={`gg-source ${props.selected === definition.id ? 'is-selected' : ''}`}>
            <button type="button" class="gg-source-select" aria-pressed={props.selected === definition.id} aria-label={`Pilih ${definition.name} Cluster ${id}`} onClick={() => props.onSelect(definition.id)}>
              <span class="gg-source-name"><NavIcon name={definition.key === 'plts' ? 'sun' : definition.key === 'pltmh' ? 'drop' : 'wind'} class="w-5 h-5" /><strong>{definition.name}</strong><span class={node().status === 2 ? 'sg-alert-text' : ''}>{gridStatus(node().status)}</span></span>
              <span class="gg-measurements"><span>Tegangan · Vout<strong>{fmt(node().vout)} <small>V</small></strong></span><span>Arus · Iout<strong>{fmt(node().iout, 3)} <small>A</small></strong></span></span>
            </button>
            <Show when={node().status === 2}><button type="button" class="sg-secondary gg-reset" disabled={!props.canControl(id)} aria-label={`Reset FAULT ${definition.name} Cluster ${id}`} onClick={() => { props.onSelect(definition.id); props.onReset(id, definition.sourceId); }}>Reset FAULT {definition.name}</button></Show>
          </div>;
        }}</For>
        <footer>{cluster().receivedAt != null ? `Pembaruan ${gridTime(cluster().receivedAt)} WIB` : 'Menunggu data ESP32 cluster ini'}</footer>
      </article>;
    }}</For></div>
    <section class="sg-card gg-records" aria-labelledby="gg-record-heading">
      <div class="sg-section-heading"><div><h2 id="gg-record-heading">Catatan pengukuran</h2><p>Vout dan Iout ketiga pembangkit pada Cluster {props.clusterId} · maksimum {MAX_MEASUREMENTS} catatan per sesi</p></div>
        <button type="button" class="sg-secondary" disabled={!records().length} onClick={exportCsv}>Unduh CSV pengukuran</button></div>
      <form class="gg-record-form" onSubmit={event => { event.preventDefault(); record(); }}><label for="gg-label">Nama pengukuran</label>
        <input id="gg-label" value={label()} maxLength="80" onInput={event => setLabel(event.currentTarget.value)} placeholder={`Pengukuran Cluster ${props.clusterId}`} />
        <button type="submit" class="sg-primary" disabled={!canRecord()}>Catat Cluster {props.clusterId}</button></form>
      <Show when={notice()}><p role="status" class="gg-record-notice">{notice()}</p></Show>
      <Show when={records().length} fallback={<p class="gg-record-notice">Catatan tersedia setelah telemetri ketiga pembangkit pada cluster terpilih aktif.</p>}>
        <div class="sg-table-scroll" tabindex="0" aria-label="Catatan tegangan dan arus"><table><thead><tr><th>Pengukuran</th><th>Cluster</th><th>Waktu telemetri (WIB)</th><th>PLTS · V / A</th><th>PLTMH · V / A</th><th>PLTB · V / A</th></tr></thead>
          <tbody><For each={records()}>{entry => <tr><th>{entry.label}</th><td>{entry.cluster}</td><td>{gridTime(entry.receivedAt)}</td><For each={entry.sources}>{source => <td>{fmt(source.vout)} / {fmt(source.iout, 3)}</td>}</For></tr>}</For></tbody></table></div>
      </Show>
    </section>
  </section>;
}
