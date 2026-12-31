import { createEffect, createMemo, createSignal, For, Index, Show } from 'solid-js';
import VirtualGridScene from './VirtualGridScene';
import { createVirtualGrid, updateVirtualLoad, applyVirtualPreset, validResistance, VIRTUAL_LIMITS } from '~/lib/virtual-grid';
import { connectedReference, calculateConnectedGrid, captureConnectedTrial, connectedTrialsCsv } from '~/lib/connected-grid';
import { SMARTGRID_SOURCES, formatGridValue as fmt, gridTime } from '~/lib/smartgrid';
import './virtual-grid.css';

export default function VirtualGridLab(props) {
  const [config, setConfig] = createSignal(createVirtualGrid());
  const [selected, setSelected] = createSignal('A1');
  const [resistanceDraft, setResistanceDraft] = createSignal('12');
  const [referenceId, setReferenceId] = createSignal(null);
  const reference = createMemo(() => connectedReference(props.state, referenceId(), props.elapsedMs, props.error));
  const currentReference = () => connectedReference(props.state, referenceId(), Date.now() - props.fetchedAt, props.error);
  const ready = () => reference().ready;
  const [records, setRecords] = createSignal([]);
  const [trialLabel, setTrialLabel] = createSignal('');
  const [notice, setNotice] = createSignal('');
  const result = createMemo(() => calculateConnectedGrid(config(), reference()));
  const load = () => result().loads.find(item => item.id === selected());
  const resistanceValid = () => resistanceDraft().trim() !== '' && validResistance(Number(resistanceDraft()));
  const inputsValid = () => ready() && resistanceValid();
  const selectedResistance = createMemo(() => config().loads[selected()].resistance);
  createEffect(() => { selected(); setResistanceDraft(String(selectedResistance())); });
  function changeLoad(id, patch) {
    if (currentReference().ready) setConfig(state => updateVirtualLoad(state, id, patch));
  }
  function preset(name) {
    if (currentReference().ready) setConfig(state => applyVirtualPreset(state, name));
  }
  function setResistance(text) {
    if (!currentReference().ready) return;
    setResistanceDraft(text);
    if (text.trim() !== '' && validResistance(Number(text))) setConfig(state => updateVirtualLoad(state, selected(), { resistance: Number(text) }));
  }
  function switchCluster(cluster) {
    if (!currentReference().ready) return;
    const enabled = cluster.enabledCount !== 3;
    setConfig(state => cluster.loads.reduce((next, item) => updateVirtualLoad(next, item.id, { enabled }), state));
  }
  function record() {
    if (!inputsValid() || records().length >= VIRTUAL_LIMITS.maxRecords) return;
    const liveReference = currentReference();
    if (!liveReference.ready) return;
    const snapshot = captureConnectedTrial(config(), liveReference, trialLabel().trim() || `Percobaan ${records().length + 1}`);
    setRecords(previous => [...previous, snapshot]); setTrialLabel(''); setNotice(`${snapshot.label} dicatat.`);
  }
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([connectedTrialsCsv(records())], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'praktikum-smart-grid-terhubung.csv';
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section class="vg-lab" aria-labelledby="vg-title">
    <div class="vg-intro"><div><span class="vg-eyebrow">PRAKTIKUM TERHUBUNG</span><h2 id="vg-title">Heatmap daya · 3 cluster, 9 beban</h2>
      <p>Beban simulasi mengikuti tegangan keluaran aktual pembangkit yang Anda pilih.</p></div><span class={`vg-virtual-badge ${ready() ? '' : 'vg-paused'}`}>{ready() ? 'Mengikuti alat' : 'Praktikum dijeda'}</span></div>
    <div class="vg-topology-note">Vout pembangkit terpilih menjadi acuan bersama sembilan beban paralel. Arus dan daya beban adalah hasil perhitungan, bukan pembacaan sensor beban.</div>
    <div class={`vg-connection ${ready() ? 'is-live' : 'is-paused'}`} role="status">{reference().reason}{ready() ? ` · ${reference().name} · ${gridTime(reference().receivedAt)} WIB` : ' Pengaturan beban dan pencatatan dikunci.'}</div>
    <div class="vg-workbench">
      <div class="vg-visual"><VirtualGridScene result={result()} selected={selected()} onSelect={setSelected} />
        <div class="vg-legend"><div><strong>Heatmap daya listrik (W)</strong><span>Abu-abu: tanpa daya atau data tidak tersedia</span></div>
          <div class="vg-gradient" /><div class="vg-legend-ticks"><span>0</span><span>6</span><span>12</span><span>18</span><span>≥24 W</span></div>
          <p>Warna menunjukkan daya, bukan suhu. Daya ≥24 W memakai warna tertinggi; angka tetap menunjukkan hasil sebenarnya.</p></div>
      </div>
      <aside class="vg-editor" aria-label="Pengaturan praktikum virtual">
        <div class="vg-reference">
          <h3>Acuan dari alat</h3><label for="vg-reference">Tegangan keluaran aktual</label>
          <select id="vg-reference" value={referenceId() ?? ''} onChange={event => setReferenceId(event.currentTarget.value === '' ? null : Number(event.currentTarget.value))}>
            <option value="">Pilih pembangkit</option><For each={SMARTGRID_SOURCES}>{item => <option value={item.id}>{item.name} · Vout</option>}</For>
          </select>
          <div class="vg-actual"><strong>{fmt(reference().voltage, 2)}</strong><span>V</span></div>
          <p class="vg-small">Nilai diperbarui dari sensor. Tegangan acuan tidak dapat diketik di simulasi.</p>
          <p class="vg-small">Vout ini bukan pengukuran bus beban gabungan. Pilih sumber sesuai percobaan.</p>
        </div>
        <div class="vg-selected"><span class="vg-eyebrow">BEBAN TERPILIH</span><div class="vg-editor-heading"><h3>Cluster {load().cluster} · {selected()}</h3>
          <button type="button" disabled={!ready()} role="switch" aria-label={`Sakelar beban terpilih ${selected()}`} aria-checked={load().enabled}
            class={`vg-switch ${load().enabled ? 'is-on' : ''}`} onClick={() => changeLoad(selected(), { enabled: !load().enabled })}>{load().enabled ? 'ON' : 'OFF'}</button></div>
          <div class="vg-input-row"><label for="vg-resistance">Resistansi (Ω)</label><input id="vg-resistance" disabled={!ready()} type="number" min="6" max="120" step="0.1" inputmode="decimal"
            value={resistanceDraft()} aria-invalid={!resistanceValid()} aria-describedby="vg-resistance-help" onInput={event => setResistance(event.currentTarget.value)} /></div>
          <input class="vg-range" disabled={!ready()} type="range" min="6" max="120" step="0.1" value={load().resistance} aria-label={`Slider resistansi ${selected()}`} onInput={event => setResistance(event.currentTarget.value)} />
          <p id="vg-resistance-help" class={!resistanceValid() ? 'vg-invalid' : 'vg-small'}>{resistanceValid() ? '6–120 Ω · pilih beban melalui model atau kartu cluster' : 'Masukkan 6–120 Ω. Perhitungan memakai nilai valid terakhir.'}</p>
          <dl class="vg-load-readings"><div><dt>Tegangan model</dt><dd>{fmt(load().voltage, 1)} <small>V</small></dd></div><div><dt>Arus hitung</dt><dd>{fmt(load().current, 3)} <small>A</small></dd></div><div><dt>Daya hitung</dt><dd>{fmt(load().power, 2)} <small>W</small></dd></div></dl>
        </div>
        <div class="vg-formula"><strong>I = V / R &nbsp; · &nbsp; P = V² / R</strong><p>Pada tegangan tetap, resistansi lebih kecil menghasilkan arus dan daya lebih besar.</p></div>
      </aside>
    </div>

    <div class="vg-summary"><div><span>Vout acuan aktual</span><strong>{fmt(result().voltage, 1)} <small>V</small></strong></div>
      <div><span>Total arus hitung</span><strong>{fmt(result().totalCurrent, 3)} <small>A</small></strong></div>
      <div><span>Total daya hitung</span><strong>{fmt(result().totalPower, 2)} <small>W</small></strong></div>
      <div><span>Beban dialiri daya</span><strong>{result().energizedCount ?? '—'}<small> / 9</small></strong></div></div>
    <div class="vg-presets"><span>Skenario cepat</span><div role="group" aria-label="Skenario praktikum virtual">
      <button type="button" disabled={!ready()} onClick={() => preset('balanced')}>Seimbang</button>
      <button type="button" disabled={!ready()} onClick={() => preset('dominant')}>Cluster A dominan</button>
      <button type="button" disabled={!ready()} onClick={() => preset('off')}>Semua beban OFF</button>
    </div><p>Skenario hanya mengubah resistor simulasi. Tegangan selalu mengikuti Vout alat; simulasi tidak menambah beban fisik.</p></div>
    <div class="vg-clusters"><Index each={result().clusters}>{cluster => <article class="vg-cluster-card" aria-label={`Kontrol Cluster ${cluster().id}`}>
      <header><div><h3>Cluster {cluster().id}</h3><p>{fmt(cluster().current, 3)} A · {fmt(cluster().share, 1)}% dari total daya</p></div><strong>{fmt(cluster().power, 2)} <small>W</small></strong></header>
      <div class="vg-share-track"><span style={{ width: `${cluster().share ?? 0}%` }} /></div>
      <Index each={cluster().loads}>{item => <div class={`vg-load-row ${selected() === item().id ? 'is-selected' : ''}`}>
        <button class="vg-load-select" type="button" aria-label={`Atur beban ${item().id}`} aria-pressed={selected() === item().id} onClick={() => setSelected(item().id)}>
          <span class="vg-swatch" style={{ background: item().color }} /><span><strong>{item().id}</strong><small>{fmt(item().resistance, 1)} Ω</small></span><span class="vg-load-power">{fmt(item().power, 2)} W</span></button>
        <button type="button" disabled={!ready()} role="switch" aria-label={`Sakelar beban ${item().id}`} aria-checked={item().enabled} class={`vg-switch ${item().enabled ? 'is-on' : ''}`}
          onClick={() => changeLoad(item().id, { enabled: !item().enabled })}>{item().enabled ? 'ON' : 'OFF'}</button>
      </div>}</Index>
      <button class="vg-cluster-toggle" type="button" disabled={!ready()} onClick={() => switchCluster(cluster())}>{cluster().enabledCount === 3 ? 'Matikan' : 'Aktifkan'} semua beban {cluster().id}</button>
    </article>}</Index></div>

    <details class="vg-guide"><summary>Panduan praktikum virtual</summary><ol>
      <li>Pastikan alat terhubung dan pilih pembangkit ONLINE sebagai acuan Vout. Pilih skenario Seimbang.</li>
      <li>Pilih beban A1, ubah resistansinya dari 12 Ω menjadi 24 Ω. Amati arus, daya, dan warna heatmap.</li>
      <li>Pengelola dapat mengirim target 5–24 V melalui kontrol alat di halaman ini. Amati perubahan Vout aktual; heatmap mengikuti hasil ukur, bukan angka target yang baru dikirim.</li>
      <li>Matikan satu beban. Bandingkan perhitungan arus total. Perubahan Vout alat juga akan memengaruhi cabang lain.</li>
      <li>Gunakan skenario Cluster A dominan, catat hasil, lalu bandingkan distribusi daya dengan skenario Seimbang.</li>
    </ol><p>Model memakai resistor ideal paralel: tanpa rugi kabel, perubahan resistansi akibat suhu, penurunan tegangan sumber, atau batas kapasitas pembangkit. Beban OFF merupakan cabang terbuka. Resistansi dan sakelar ini hanya milik model. Koneksi putus, data kedaluwarsa, sumber OFF/FAULT, atau overload sumber acuan menghentikan praktikum; data kosong ditampilkan sebagai —. Pengaturan beban dipertahankan dan perhitungan dilanjutkan ketika data valid kembali.</p></details>

    <section class="vg-records" aria-labelledby="vg-record-heading"><div class="vg-record-heading"><div><h3 id="vg-record-heading">Catatan percobaan</h3><p>Disimpan selama sesi halaman ini · maksimum 30 percobaan</p></div>
      <button type="button" class="sg-secondary" disabled={!records().length} onClick={exportCsv}>Unduh CSV percobaan</button></div>
      <div class="vg-record-form"><label for="vg-trial-name">Nama percobaan</label><input id="vg-trial-name" value={trialLabel()} maxlength="80" placeholder={`Percobaan ${records().length + 1}`} onInput={event => setTrialLabel(event.currentTarget.value)} />
        <button type="button" class="sg-primary" disabled={!inputsValid() || records().length >= VIRTUAL_LIMITS.maxRecords} onClick={record}>Catat hasil</button></div>
      <Show when={records().length >= VIRTUAL_LIMITS.maxRecords}><p class="vg-small">Batas 30 percobaan tercapai. Unduh CSV sebelum menghapus catatan untuk memulai sesi baru.</p></Show>
      <p class="vg-small" role="status">{notice()}</p>
      <Show when={records().length} fallback={<p class="vg-record-empty">Belum ada catatan. Atur beban, lalu pilih Catat hasil untuk menyimpan titik pengamatan.</p>}>
        <div class="sg-table-scroll" tabindex="0" aria-label="Hasil percobaan virtual"><table><thead><tr><th>Percobaan / WIB</th><th>Acuan / Vout (V)</th><th>A (W)</th><th>B (W)</th><th>C (W)</th><th>Total (A)</th><th>Total (W)</th></tr></thead>
          <tbody><For each={records()}>{trial => <tr><th>{trial.label}<small>{gridTime(trial.at)}</small></th><td>{trial.reference.name}<small>{fmt(trial.voltage, 2)} V · data {gridTime(trial.reference.receivedAt)}</small></td><For each={trial.clusters}>{cluster => <td>{fmt(cluster.power, 2)}</td>}</For><td>{fmt(trial.totalCurrent, 3)}</td><td>{fmt(trial.totalPower, 2)}</td></tr>}</For></tbody></table></div>
        <div class="vg-record-footer"><span>CSV menyertakan sumber, waktu telemetri, Vout aktual, dan hasil perhitungan 9 beban. Unduh sebelum meninggalkan halaman.</span><button type="button" class="sg-secondary" onClick={() => { setRecords([]); setNotice('Catatan sesi dihapus.'); }}>Hapus catatan sesi</button></div>
      </Show>
    </section>
  </section>;
}
