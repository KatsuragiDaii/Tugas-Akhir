import { createEffect, onMount, onCleanup } from 'solid-js';
import { SMARTGRID_SOURCES, gridTime, formatGridValue } from '~/lib/smartgrid';

export default function GridTrend(props) {
  let element, chart, disposed = false;
  const apply = () => {
    const series = props.series;
    const unit = props.unit;
    const digits = unit === 'A' ? 3 : 2;
    if (!chart) return;
    chart.updateOptions({ yaxis: { min: 0, title: { text: unit }, labels: { formatter: v => formatGridValue(v, digits) } },
      tooltip: { x: { formatter: v => `${gridTime(v)} WIB` }, y: { formatter: v => Number.isFinite(v) ? `${formatGridValue(v,digits)} ${unit}` : '—' } },
      series }, false, false);
  };
  createEffect(apply);
  onMount(async () => {
    const { default: ApexCharts } = await import('apexcharts');
    if (disposed) return;
    chart = new ApexCharts(element, {
      chart: { type: 'line', height: 270, fontFamily: 'Poppins, sans-serif', toolbar: { show: false },
        animations: { enabled: false }, zoom: { enabled: false }, parentHeightOffset: 0 },
      series: props.series, colors: SMARTGRID_SOURCES.map(s => s.color),
      stroke: { width: 2.5, curve: 'straight' }, markers: { size: 2 }, dataLabels: { enabled: false },
      legend: { position: 'top', horizontalAlign: 'left', fontSize: '14px' },
      grid: { borderColor: '#e5ecee' },
      xaxis: { type: 'datetime', labels: { formatter: (_value, timestamp) => gridTime(timestamp) } },
      noData: { text: 'Menunggu sampel dari alat…' },
    });
    await chart.render();
    if (!disposed) apply();
  });
  onCleanup(() => { disposed = true; chart?.destroy(); chart = null; });
  return <div class="sg-trend" role="img" aria-label={`Grafik ${props.scopeLabel || ('Cluster ' + (props.clusterId || 'A'))}: PLTS, PLTMH, PLTB dalam ${props.unit}, waktu WIB`}><div ref={element} /></div>;
}
