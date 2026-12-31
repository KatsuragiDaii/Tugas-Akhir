import { createMemo, createSignal, For, Show } from 'solid-js';
import { brokerConnectionInfo, clusterConnection } from '~/lib/generator-grid';
import { formatGridValue as fmt, gridTime } from '~/lib/smartgrid';
import { REGISTER_GROUPS, loadSharingLabel, registerRows } from '~/lib/grid-registers';
import { streamLabels } from '~/lib/smartgrid-stream';
import './mqtt-readings.css';

function RegisterDetails(props) {
  const [group, setGroup] = createSignal(null);
  const snapshot = () => props.snapshot;
  const rows = createMemo(() => registerRows(snapshot(), group()));
  const count = () => snapshot()?.rawRegisters?.length ??
    (snapshot()?.rawTags ? Object.keys(snapshot().rawTags).length : null);

  return <details class="sg-register-map">
    <summary>
      Rincian paket MQTT
      <Show when={count() != null}><span class="sg-register-count">{count()} dari 34 register</span></Show>
    </summary>
    <div class="sg-section-heading">
      <div class="sg-tabs" role="group" aria-label="Kelompok register">
        <For each={REGISTER_GROUPS}>{item =>
          <button type="button" classList={{ 'is-selected': group() === item.id }}
            aria-pressed={group() === item.id} onClick={() => setGroup(item.id)}>{item.name}</button>
        }</For>
      </div>
      <span>Alamat HMI dimulai dari 0</span>
    </div>
    <div class="sg-table-scroll" tabindex="0" aria-label="Nilai register sebelum dan sesudah konversi">
      <table><thead><tr><th>Tag ESP32</th><th>Alamat</th><th>Nilai mentah</th><th>Hasil</th></tr></thead>
        <tbody><For each={rows()}>{row =>
          <tr><th scope="row"><code>{row.name.match(/ESP32_MB_|[^_]+_?/g).map(part => <span>{part}</span>)}</code></th><td>{row.address}</td>
            <td>{row.raw ?? '—'}</td><td>{row.display}</td></tr>
        }</For></tbody>
      </table>
    </div>
    <p>Vin, Vout, target, OVP dan efisiensi dibagi 100. Iout dan OCP dibagi 1.000. Kp, Ki dan Kd dibagi 10.</p>
    <Show when={snapshot()?.telemetryFormat === 'registers'}>
      <p>Paket memakai array 34 register. Nama tag di tabel menunjukkan padanan setiap alamat.</p>
    </Show>
    <For each={snapshot()?.telemetryWarnings}>{warning => <p class="sg-register-warning">{warning}</p>}</For>
  </details>;
}

export default function BrokerConnection(props) {
  const info = createMemo(() => brokerConnectionInfo(props.state));
  const grid = () => props.state?.grid;
  const snapshot = () => props.live ? grid()?.snapshot : null;
  const topic = () => grid()?.telemetryTopic ?? (grid()?.configured ? 'Topik pengukuran' : 'Menunggu topik MQTT');
  const overload = () => snapshot()?.overloadSource;

  return <section class="sg-broker" aria-label="Telemetri Smart Grid">
    <div class="sg-packet">
      <div class="sg-broker-target">
        <h2>Target global</h2>
        <strong>{fmt(snapshot()?.targetVoltage)} <small>V</small></strong>
        <span>PLTS · PLTMH · PLTB</span>
      </div>
      <div class="sg-feed">
        <div class="sg-feed-head">
          <div class="sg-feed-topic">
            <code>{topic()}</code>
            <Show when={snapshot()?.qos != null}><span>QoS {snapshot().qos}</span></Show>
          </div>
          <div class="sg-link-status" role="status">
            <span classList={{ 'is-active': props.stream === 'connected' }}>{streamLabels[props.stream]}</span>
            <Show when={props.stream === 'connected'}>
              <span classList={{ 'is-active': info().connected }}>{info().label}</span>
              <span classList={{ 'is-active': props.live }}>{clusterConnection(grid(),props.live)}</span>
            </Show>
          </div>
        </div>
        <dl class="sg-feed-values">
          <div><dt>Waktu HMI</dt><dd>{snapshot()?.terminalTime ?? '—'}</dd></div>
          <div><dt>Grup</dt><dd>{snapshot()?.groupName ?? '—'}</dd></div>
          <div><dt>Beban berlebih</dt><dd classList={{ 'sg-alert-text': [0,1,2].includes(overload()) }}>{loadSharingLabel(overload())}</dd></div>
          <div><dt>Saran donor</dt><dd>{loadSharingLabel(snapshot()?.suggestedDonor,true)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="sg-packet-foot">
      <Show when={!props.live && props.stream === 'connected'}>
        <p>{grid()?.snapshot ? 'Menunggu paket baru. Pengukuran dan pemilihan sumber dihentikan sementara.' : info().message}</p>
      </Show>
      <Show when={info().error}><p class="sg-inline-error" role="status">{info().error}</p></Show>
      <Show when={grid()?.snapshot}>
        <span class="sg-server-time">Paket terakhir diterima server {gridTime(grid().snapshot.receivedAt)} WIB</span>
      </Show>
      <RegisterDetails snapshot={snapshot()} />
    </div>
  </section>;
}
