import { createMemo, createSignal, For, Show } from 'solid-js';
import { PV_PREVIEW_SCENARIOS, previewPvScenario } from '~/lib/analytics-preview';
import { saveAnalyticFile } from '~/lib/energy-analytics';

const fmt = (value, digits = 1) => value.toLocaleString('id-ID', {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
});

function CurveFigure(props) {
  const [metric, setMetric] = createSignal('current');
  const isCurrent = () => metric() === 'current';
  const m = () => props.result.metrics;
  // Both curves share fixed axes so the differences stay visible across scenarios.
  const yMax = () => isCurrent() ? 8 : 140;
  const x = voltage => 65 + voltage / 24 * 690;
  const y = value => 260 - value / yMax() * 220;
  const line = points => points.map(p => `${x(p.voltage).toFixed(2)},${y(p[metric()]).toFixed(2)}`).join(' ');
  const selectedLine = createMemo(() => line(props.result.points));
  const peakY = () => y(isCurrent() ? m().imp : m().pmax);
  const title = () => isCurrent() ? 'Kurva arus–tegangan (I–V)' : 'Kurva daya–tegangan (P–V)';
  return <article class="ea-card">
    <div class="ea-section-title">
      <div><h3>{title()}</h3><p>{props.result.scenario.label} · sapuan sintetis</p></div>
      <div class="ea-segment ea-preview-switch" role="group" aria-label="Tampilan kurva">
        <button type="button" aria-pressed={isCurrent()} onClick={() => setMetric('current')}>I–V</button>
        <button type="button" aria-pressed={!isCurrent()} onClick={() => setMetric('power')}>P–V</button>
      </div>
    </div>
    <svg class="ea-preview-curve" viewBox="0 0 800 315" role="img"
      aria-label={`${title()} sintetis, ${props.result.scenario.label}, MPP ${fmt(m().pmax)} W pada ${fmt(m().vmp)} V dan ${fmt(m().imp, 2)} A`}>
      <title>Kurva skenario dan acuan penyinaran merata</title>
      <defs>
        <linearGradient id="ea-pv-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0d9b87" stop-opacity=".15"/>
          <stop offset="100%" stop-color="#0d9b87" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <For each={[0, .25, .5, .75, 1]}>{t => <g>
        <line x1="65" x2="755" y1={y(t * yMax())} y2={y(t * yMax())} stroke="#d9e5e8" stroke-dasharray="3 5"/>
        <text x="52" y={y(t * yMax()) + 5} text-anchor="end">{t * yMax()}</text>
      </g>}</For>
      <For each={[0, 4, 8, 12, 16, 20, 24]}>{v => <text x={x(v)} y="282" text-anchor="middle">{v}</text>}</For>
      <text x="65" y="21">{isCurrent() ? 'Arus (A)' : 'Daya (W)'}</text>
      <text x="420" y="308" text-anchor="middle">Tegangan (V)</text>
      <polygon points={`${selectedLine()} 65,260`} fill="url(#ea-pv-fill)"/>
      <polyline points={line(props.result.reference)} fill="none" stroke="#8a9ca5" stroke-width="2" stroke-dasharray="6 5"/>
      <polyline points={selectedLine()} fill="none" stroke="#078978" stroke-width="3"/>
      <line x1={x(m().vmp)} x2={x(m().vmp)} y1={peakY()} y2="260" stroke="#d99925" stroke-dasharray="4 4"/>
      <circle cx={x(m().vmp)} cy={peakY()} r="7" fill="#ef971a" stroke="white" stroke-width="2">
        <title>{fmt(m().vmp)} V · {fmt(m().imp, 2)} A · {fmt(m().pmax)} W</title>
      </circle>
      <text x={x(m().vmp) - 10} y={peakY() - 15} text-anchor="end" class="ea-mpp-label">MPP · {fmt(m().pmax)} W</text>
    </svg>
    <div class="ea-preview-legend">
      <span><i class="ea-line-selected"/>Skenario terpilih</span>
      <span><i class="ea-line-reference"/>Acuan penyinaran merata</span>
      <span><i class="ea-point-mpp"/>Titik MPP</span>
    </div>
    <dl class="ea-preview-conditions">
      <div><dt>Irradiansi</dt><dd>{props.result.scenario.irradiance} W/m²</dd></div>
      <div><dt>Suhu panel</dt><dd>{props.result.scenario.temperature} °C</dd></div>
      <div><dt>Voc</dt><dd>{fmt(m().voc)} V</dd></div>
      <div><dt>Isc</dt><dd>{fmt(m().isc)} A</dd></div>
    </dl>
    <p class="ea-help">
      Titik oranye menunjukkan daya terbesar dari {props.result.points.length} sampel.
      <Show when={props.result.key === 'normal'}> Kurva yang dipilih berimpit dengan garis acuan.</Show>
    </p>
  </article>;
}

export default function PreviewCurveLab() {
  const [scenario, setScenario] = createSignal('normal');
  const result = createMemo(() => previewPvScenario(scenario()));
  const m = () => result().metrics;
  const download = () => saveAnalyticFile(JSON.stringify({
    schemaVersion: 2, engine: 'Simulasi karakteristik panel dengan data sintetis',
    units: {voltage: 'V', current: 'A', power: 'W', fillFactor: '%', irradiance: 'W/m²', temperature: '°C'},
    ...result(),
  }, null, 2), `pratinjau-pv-${scenario()}.json`, 'application/json');

  return <div class="ea-stack">
    <div class="ea-section-title ea-preview-toolbar">
      <div><h2>Karakteristik panel surya</h2><p>Bandingkan kurva I–V dan P–V dengan acuan penyinaran merata.</p></div>
      <label>Skenario
        <select value={scenario()} onChange={e => setScenario(e.currentTarget.value)}>
          <For each={Object.entries(PV_PREVIEW_SCENARIOS)}>{([key, value]) => <option value={key}>{value.label}</option>}</For>
        </select>
      </label>
    </div>
    <div class="ea-metrics" aria-live="polite">
      <div><span>Daya maksimum</span><strong>{fmt(m().pmax)} <small>W</small></strong><small>Pmax pada kurva contoh</small></div>
      <div><span>Tegangan MPP</span><strong>{fmt(m().vmp)} <small>V</small></strong><small>Vmp</small></div>
      <div><span>Arus MPP</span><strong>{fmt(m().imp, 2)} <small>A</small></strong><small>Imp</small></div>
      <div><span>Fill factor</span><strong>{fmt(m().fillFactor)} <small>%</small></strong><small>Pmax / (Voc × Isc)</small></div>
    </div>
    <div class="ea-preview-analysis">
      <CurveFigure result={result()}/>
      <aside class="ea-card ea-preview-insight">
        <div class="ea-section-title"><h3>Ringkasan analitik</h3><span class="ea-badge">CONTOH</span></div>
        <h3>{result().scenario.title}</h3>
        <p>{result().scenario.explanation}</p>
        <div class="ea-preview-delta">
          <span>Selisih Pmax terhadap acuan</span>
          <strong>{fmt(result().lossPercent)}%</strong>
          <small>{result().lossPercent > 0 ? 'Lebih rendah dari penyinaran merata' : 'Sama dengan kurva acuan'}</small>
        </div>
        <div class="ea-model-status">
          <span>Status model AI</span><strong>Belum dilatih</strong>
          <p>Kurva dihitung dengan rumus simulasi. Hasilnya belum dikalibrasi terhadap panel laboratorium.</p>
        </div>
      </aside>
    </div>
    <section class="ea-card ea-preview-recommendation">
      <span class="ea-eyebrow">REKOMENDASI CONTOH</span>
      <h3>{result().scenario.recommendation}</h3>
      <p>{result().scenario.nextStep}</p>
    </section>
    <div class="ea-actions ea-no-print">
      <button type="button" class="ea-secondary" onClick={download}>Unduh ringkasan skenario PV</button>
    </div>
  </div>;
}
