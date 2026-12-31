import { For, Show } from 'solid-js';
import { NavIcon } from '~/components/icons';
import { SOURCE_NODES } from '~/lib/distribution-grid';
import { formatGridValue as fmt, gridStatus } from '~/lib/smartgrid';
import './mqtt-readings.css';

function Measurement(props) {
  const missing = () => props.value == null;
  return <div class={props.primary ? 'sg-output' : 'sg-other-reading'}>
    <dt>{props.label}</dt>
    <dd>
      <strong>{fmt(props.value,props.digits ?? 2)}</strong>
      <Show when={!missing()}><small> {props.unit}</small></Show>
      <Show when={missing() && props.available}><small class="sg-not-sent">Tidak dikirim</small></Show>
    </dd>
  </div>;
}

export default function SourceReadings(props) {
  const reading = source => props.result.nodes.find(node => node.id === source.id);
  return <div class="sg-readout" role="group" aria-label="Pengukuran tiga pembangkit">
    <For each={SOURCE_NODES}>{source => {
      const current = () => reading(source);
      const status = () => current().status;
      const selected = () => props.selected === source.id;
      return <article class="sg-meter" classList={{ 'is-selected': selected() }}
        aria-label={`Pengukuran sumber ${source.name}`} style={{ '--source-color': source.color }}>
        <button type="button" class="sg-meter-head" onClick={() => props.onSelect(source.id)} aria-pressed={selected()}>
          <span class="sg-meter-icon">
            <NavIcon name={source.key === 'plts' ? 'sun' : source.key === 'pltmh' ? 'drop' : 'wind'} class="w-6 h-6"/>
          </span>
          <strong>{source.name}</strong>
          <span class={`sg-pill ${status() === 1 ? 'sg-online' : status() === 2 ? 'sg-fault' : 'sg-neutral'}`}>
            <i aria-hidden="true"/>{gridStatus(status())}
          </span>
        </button>
        <dl class="sg-meter-values">
          <Measurement primary label="Tegangan keluar · Vout" value={current().vout} unit="V" available={current().statusAvailable} />
          <Measurement label="Tegangan masuk · Vin" value={current().vin} unit="V" available={current().statusAvailable} />
          <Measurement label="Arus keluar · Iout" value={current().iout} digits={3} unit="A" available={current().statusAvailable} />
        </dl>
        <Show when={status() === 2}>
          <button type="button" class="sg-secondary" disabled={!props.canControl} onClick={() => props.onReset(source.sourceId)}>Reset FAULT {source.name}</button>
        </Show>
      </article>;
    }}</For>
  </div>;
}
