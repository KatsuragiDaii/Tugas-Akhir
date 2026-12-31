import { createMemo, For, Show } from 'solid-js';
import { curvePlotPoints, analyticNumber as fmt } from '~/lib/energy-analytics';

export default function CurveChart(props) {
  const plotted=createMemo(()=>curvePlotPoints(props.analysis));
  const xMax=createMemo(()=>Math.max(1,props.analysis.maxVoltage ?? 0));
  const yMax=createMemo(()=>Math.max(0.01,...props.analysis.points.map(p=>p[props.metric])) * 1.1);
  const x=v=>56+v/xMax()*494, y=v=>248-v/yMax()*208;
  const line=()=>plotted().map(p=>`${x(p.voltage)},${y(p[props.metric])}`).join(' ');
  return <figure class="ea-chart"><figcaption><h3>{props.metric==='current'?'Kurva I–V':'Kurva P–V'}</h3><span>{props.metric==='current'?'Arus (A)':'Daya (W)'} terhadap tegangan (V)</span></figcaption>
    <Show when={props.analysis.count} fallback={<div class="ea-chart-empty">Muat log alat atau impor CSV untuk melihat titik pengukuran.</div>}>
      <svg viewBox="0 0 580 300" role="img" aria-label={`${props.metric==='current'?'Arus':'Daya'} terhadap tegangan ${props.analysis.plant.toUpperCase()}; ${props.analysis.count} pengukuran valid`}>
        <For each={[0,.25,.5,.75,1]}>{t=><g><line x1="56" x2="550" y1={y(t*yMax())} y2={y(t*yMax())} stroke="#dce7e9"/>
          <text x="48" y={y(t*yMax())+5} text-anchor="end">{fmt(t*yMax(),1)}</text>
          <text x={x(t*xMax())} y="270" text-anchor="middle">{fmt(t*xMax(),1)}</text></g>}</For>
        <text x="302" y="294" text-anchor="middle">Tegangan (V)</text>
        <Show when={props.analysis.qualifiedSweep}><polyline points={line()} fill="none" stroke={props.metric==='current'?'#0f7583':'#b17518'} stroke-width="2" opacity=".55"/></Show>
        <For each={plotted()}>{p=><circle cx={x(p.voltage)} cy={y(p[props.metric])} r="3" fill={props.metric==='current'?'#0f7583':'#b17518'} opacity=".75"><title>{fmt(p.voltage,3)} V · {fmt(p.current,3)} A · {fmt(p.power,3)} W</title></circle>}</For>
        <Show when={props.analysis.peak}>{p=><g><circle cx={x(p().voltage)} cy={y(p()[props.metric])} r="6" fill="#ffffff" stroke="#9b3d20" stroke-width="3"/><title>Daya tertinggi teramati: {fmt(p().power)} W</title></g>}</Show>
      </svg>
      <p>Titik merah: daya tertinggi teramati. {props.analysis.qualifiedSweep?'Garis menghubungkan titik sapuan; tanpa ekstrapolasi.':'Titik operasi tidak dihubungkan sebagai kurva karakteristik.'}
        {props.analysis.count>400 ? ` Tampilan diringkas menjadi ${plotted().length} titik; analisis dan ekspor memakai seluruh data valid.` : ''}</p>
    </Show>
  </figure>;
}
