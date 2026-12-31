import { createMemo, createSignal, For, Show } from 'solid-js';
import { PREVIEW_OBJECTIVES, PREVIEW_SOURCES, PREVIEW_BATTERY_SOC, previewDispatch } from '~/lib/analytics-preview';
import { analyticNumber as fmt, saveAnalyticFile } from '~/lib/energy-analytics';

const rows = [
  {key: 'baseline', label: 'Kondisi awal', total: 'baselineSupplied', missing: 'baselineDeficit'},
  {key: 'proposal', label: 'Usulan', total: 'supplied', missing: 'deficit'},
];
const battery = PREVIEW_SOURCES.find(source => source.id === 'battery');
const renewableSources = PREVIEW_SOURCES.filter(source => source.id !== 'battery');

function DispatchChart(props) {
  const data = () => props.result;
  const description = row => [
    row.label,
    ...data().sources.map(s => `${s.label} ${fmt(s[row.key])} W`),
    `Defisit ${fmt(data()[row.missing])} W`,
  ].join(', ');
  return <div class="ea-stack">
    <div class="ea-metrics ea-preview-kpis">
      <div><span>Kebutuhan beban</span><strong>{fmt(data().demand)} <small>W</small></strong><small>Skenario sintetis</small></div>
      <div><span>Suplai usulan</span><strong>{fmt(data().supplied)} <small>W</small></strong>
        <small>{data().deficit > 0 ? 'Belum mencukupi beban' : 'Sesuai kebutuhan beban'}</small>
      </div>
      <div><span>Porsi terbarukan</span><strong>{fmt(data().renewableShare, 1)} <small>%</small></strong><small>Dari total suplai usulan</small></div>
    </div>
    <section class="ea-card">
      <h3>Kontribusi sumber terhadap beban</h3>
      <p class="ea-help">{data().objectiveLabel} · simulasi skenario</p>
      <For each={rows}>{row => <div class="ea-dispatch-row">
        <span>{row.label}</span>
        <div class="ea-dispatch-bar" role="img" aria-label={description(row)}>
          <For each={data().sources}>{s => <span
            style={{width: `${s[row.key] / data().demand * 100}%`, 'background-color': s.color}}
            title={`${s.label} ${fmt(s[row.key])} W`}/>}</For>
        </div>
        <strong>{fmt(data()[row.total])} W</strong>
      </div>}</For>
      <div class="ea-preview-legend">
        <For each={PREVIEW_SOURCES}>{s => <span><i class="ea-source-dot" style={{'background-color': s.color}}/>{s.label}</span>}</For>
        <span><i class="ea-source-dot ea-unmet"/>Belum terpenuhi</span>
      </div>
      <div class="ea-notice ea-dispatch-balance" classList={{'ea-deficit': data().deficit > 0}} role="status">
        <p>{data().deficit > 0
          ? `Defisit usulan sebesar ${fmt(data().deficit)} W. Kurangi beban atau evaluasi sumber tambahan.`
          : `Beban ${data().demand} W terpenuhi dalam skenario ini.`}</p>
        <p>Kontribusi baterai sebesar {fmt(data().sources[3].baseline)} W pada kondisi awal dan {fmt(data().sources[3].proposal)} W pada usulan.</p>
        <Show when={data().baselineDeficit > 0}><p>Kondisi awal kekurangan {fmt(data().baselineDeficit)} W.</p></Show>
      </div>
      <p class="ea-help">{data().rule}</p>
    </section>
  </div>;
}

function SettingsTable(props) {
  const download = () => saveAnalyticFile(JSON.stringify({
    schemaVersion: 2, engine: 'Simulasi pembagian daya dengan aturan lokal',
    assumptions: ['Data sintetis', 'SOC tetap selama simulasi', 'Usulan belum diterapkan ke perangkat'],
    units: {power: 'W', soc: '%', renewableShare: '%'}, ...props.result,
  }, null, 2), 'pratinjau-optimasi-smartgrid.json', 'application/json');
  return <section class="ea-card">
    <div class="ea-section-title"><h3>Usulan pengaturan</h3><span class="ea-badge">Belum diterapkan</span></div>
    <div class="ea-table-scroll">
      <table>
        <caption>Perbandingan daya sumber untuk beban {props.result.demand} W</caption>
        <thead><tr><th>Sumber</th><th>Kondisi awal</th><th>Usulan</th><th>Arah pengaturan</th></tr></thead>
        <tbody><For each={props.result.sources}>{s => <tr>
          <th scope="row"><i class="ea-source-dot" style={{'background-color': s.color}}/>{s.label}</th>
          <td>{fmt(s.baseline)} W</td><td><strong>{fmt(s.proposal)} W</strong></td><td>{s.direction}</td>
        </tr>}</For></tbody>
      </table>
    </div>
    <p class="ea-help">Gunakan usulan ini untuk membandingkan skenario praktikum. Pengaturan panel, kipas, pompa, dan baterai tetap berada di luar simulasi.</p>
    <div class="ea-actions ea-no-print">
      <button type="button" class="ea-secondary" onClick={download}>Unduh usulan SmartGrid</button>
    </div>
  </section>;
}

export default function PreviewOptimization() {
  const [objective, setObjective] = createSignal('renewable');
  const [demand, setDemand] = createSignal(180);
  const [preview, setPreview] = createSignal(previewDispatch());
  // Hide stale results from the page, printout and export until the next preview.
  const current = createMemo(() => preview().objective === objective() && preview().demand === demand());
  const makePreview = () => setPreview(previewDispatch(demand(), objective()));

  return <div class="ea-stack">
    <div class="ea-section-title ea-preview-toolbar">
      <div><h2>Rencana pengaturan energi</h2><p>Bandingkan kondisi awal dengan usulan pembagian daya.</p></div>
      <label>Tujuan
        <select value={objective()} onChange={e => setObjective(e.currentTarget.value)}>
          <For each={Object.entries(PREVIEW_OBJECTIVES)}>{([key, label]) => <option value={key}>{label}</option>}</For>
        </select>
      </label>
    </div>
    <div class="ea-preview-optimization">
      <section class="ea-card">
        <h3>Kondisi skenario</h3>
        <div class="ea-demand-label">
          <label for="ea-preview-demand">Kebutuhan beban</label><output for="ea-preview-demand">{demand()} W</output>
        </div>
        <input id="ea-preview-demand" class="ea-demand-range" type="range" min="60" max="280" step="10"
          aria-valuetext={`${demand()} W`} value={demand()} onInput={e => setDemand(Number(e.currentTarget.value))}/>
        <div class="ea-range-endpoints"><span>60 W</span><span>280 W</span></div>
        <dl class="ea-preview-resources">
          <For each={renewableSources}>{source => <div><dt>{source.label} tersedia</dt><dd>{source.cap} W</dd></div>}</For>
          <div><dt>SOC baterai contoh</dt><dd>{PREVIEW_BATTERY_SOC}%</dd></div>
          <div><dt>Batas suplai baterai</dt><dd>{battery.cap} W</dd></div>
        </dl>
        <p class="ea-help">Status pengisian baterai (SOC) tetap selama simulasi. Semua kapasitas di sini adalah nilai contoh.</p>
        <button type="button" class="ea-primary ea-preview-action" onClick={makePreview}>Pratinjau rekomendasi</button>
      </section>
      <Show when={current()} fallback={<div class="ea-card ea-pending" role="status">
        <h3>Parameter skenario berubah</h3>
        <p>Pilih <strong>Pratinjau rekomendasi</strong> untuk menghitung pembagian daya bagi beban {demand()} W.</p>
        <p>Tujuan yang dipilih adalah {PREVIEW_OBJECTIVES[objective()].toLowerCase()}.</p>
      </div>}>
        <DispatchChart result={preview()}/>
      </Show>
    </div>
    <Show when={current()}><SettingsTable result={preview()}/></Show>
  </div>;
}
