import HmiLog from '~/components/smartgrid/HmiLog';
import { batch, createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import ContentLayout from '~/partials/layout/content.layout';
import PageHeader from '~/components/PageHeader';
import { GridIcon } from '~/components/icons';
import GridTrend from '~/components/smartgrid/GridTrend';
import DistributionLab from '~/components/smartgrid/DistributionLab';
import BrokerConnection from '~/components/smartgrid/BrokerConnection';
import { UseAuthCtx } from '~/context/auth.context';
import { smartgridApi } from '~/lib/smartgrid-api';
import { openSmartGridStream, streamLabels } from '~/lib/smartgrid-stream';
import { distributionIsLive, GRID_METRICS } from '~/lib/distribution-grid';
import { clusterConnection } from '~/lib/generator-grid';
import { canManageGrid, canReadGrid, formatGridValue as fmt, sourceName, validGridTarget, isGridPending, appendGridHistory, gridSeries } from '~/lib/smartgrid';
import '~/components/smartgrid/smartgrid.css';

export default function SmartGrid() {
  const { auth } = UseAuthCtx();
  const [state,setState] = createSignal(null), [fetchedAt,setFetchedAt] = createSignal(0), [clock,setClock] = createSignal(Date.now());
  const [stream,setStream] = createSignal('connecting');
  const [error,setError] = createSignal(''), [writeError,setWriteError] = createSignal('');
  const [draft,setDraft] = createSignal(''), [edited,setEdited] = createSignal(false), [sending,setSending] = createSignal(false);
  const [history,setHistory] = createSignal([]), [metric,setMetric] = createSignal('vout');
  const grid = () => state()?.grid, snapshot = () => grid()?.snapshot;
  const readable = () => canReadGrid(auth()?.role), allowed = () => canManageGrid(auth()?.role);
  const live = (elapsed = clock()-fetchedAt()) => distributionIsLive(state(),elapsed,error());
  const pending = () => sending() || isGridPending(grid()?.command);
  const controlsReady = () => allowed() && grid()?.controlConfigured === true && live() && !pending();
  const min = () => grid()?.limits?.minVoltage ?? 5, max = () => grid()?.limits?.maxVoltage ?? 24;
  const valid = () => validGridTarget(draft(),min(),max());
  const unchanged = () => Number(draft()) === snapshot()?.targetVoltage;
  const connectionText = () => stream() === 'connected' ? clusterConnection(grid(),live()) : streamLabels[stream()];
  const parameter = () => GRID_METRICS.find(item => item.key === metric());
  const series = createMemo(() => gridSeries(history(),metric()));
  let controller, session = 0;
  const readToken = createMemo(() => readable() ? auth()?.token : null);
  createEffect(() => {
    const token = readToken();
    if (!token) return;
    const currentSession = ++session, active = new AbortController();
    controller = active;
    setDraft(''); setEdited(false); setWriteError('');
    const stop = openSmartGridStream({
      token,
      onStatus: (status, message) => batch(() => {
        setStream(status);
        setError(message);
        if (status !== 'connected') setState(null);
      }),
      onState: (value, at) => batch(() => {
        setState(value);
        setFetchedAt(at);
        setClock(Date.now());
        const target = value.grid.snapshot?.targetVoltage;
        if (!edited() && Number.isFinite(target)) setDraft(target.toFixed(2));
      }),
    });
    // These timers are local only. Data always arrives through the stream.
    const clockTimer = setInterval(() => setClock(Date.now()),500);
    const historyTimer = setInterval(() => {
      const now = Date.now();
      setHistory(rows => appendGridHistory(rows,snapshot(),live(now-fetchedAt()),now));
    },5000);
    onCleanup(() => {
      stop();
      active.abort();
      clearInterval(clockTimer);
      clearInterval(historyTimer);
      if (session === currentSession) {
        session++; setState(null); setHistory([]); setSending(false);
      }
    });
  });
  async function send(kind,value) {
    if (!allowed() || grid()?.controlConfigured !== true || !live(Date.now()-fetchedAt()) || pending()) return;
    if (kind === 'target' && (!validGridTarget(value,min(),max()) || value === snapshot().targetVoltage)) return;
    if (kind === 'reset' && snapshot().sources.find(s => s.id === value)?.status !== 2) return;
    const currentSession = session; setSending(true); setWriteError('');
    // The stream carries command progress and readback. A late HTTP response
    // must never overwrite a newer telemetry frame or revive a lost connection.
    try { await smartgridApi[kind](auth().token,value,controller?.signal); }
    catch (e) { if (currentSession === session) setWriteError(e.message); }
    finally { if (currentSession === session) setSending(false); }
  }
  const edit = value => { setDraft(value); setEdited(true); };
  return <ContentLayout bg="bg-sisgrid-bg"><div class="sg-page font-poppins">
    <PageHeader title="Smart Grid" icon={<GridIcon class="w-12 h-12" />} />
    <Show when={readable()} fallback={<div class="sg-notice sg-error">Akun ini belum memiliki akses Smart Grid.</div>}>
      <Show when={error()}><div class="sg-notice sg-error" role="alert">{error()}</div></Show>
      <BrokerConnection state={state()} stream={stream()} live={live()} />
      <Show when={grid() && !grid().configured}><p class="sg-notice">Topik data Smart Grid belum dikonfigurasi pada server.</p></Show>
      <Show when={grid()?.telemetryError}><p class="sg-notice sg-error" role="alert">{grid().telemetryError}</p></Show>
      <DistributionLab state={state()} elapsedMs={clock()-fetchedAt()} fetchedAt={fetchedAt()} error={error()} canControl={controlsReady()} onReset={sourceId => void send('reset',sourceId)} />
      <HmiLog token={readToken()} snapshot={snapshot()} live={live()} />
      <section class="sg-regulation" aria-labelledby="sg-target-heading">
        <div class="sg-control"><span class="sg-eyebrow">KONTROL ALAT · TARGET GLOBAL</span><h2 id="sg-target-heading">Target tegangan pembangkit</h2>
          <p>Satu target untuk PLTS, PLTMH, dan PLTB. Pengaturan ini tidak memilih sambungan sumber ke Cluster A–C.</p>
          <form onSubmit={event => { event.preventDefault(); void send('target',Number(draft())); }}>
            <div class="sg-target-row"><label for="sg-voltage">Target baru <span>(V DC)</span></label>
              <input id="sg-voltage" type="number" inputmode="decimal" min={min()} max={max()} step="0.01" placeholder="—" value={edited() || live() ? draft() : ''} disabled={!controlsReady()}
                aria-describedby="sg-voltage-help" aria-invalid={draft() !== '' && !valid()} onInput={e => edit(e.currentTarget.value)} /></div>
            <input type="range" class="sg-slider" aria-label="Atur target tegangan global" min={min()} max={max()} step="0.1" value={valid() && (edited() || live()) ? Number(draft()) : min()}
              disabled={!controlsReady()} onInput={e => edit(Number(e.currentTarget.value).toFixed(2))} />
            <div class="sg-range-labels"><span>{min()} V</span><span>Maksimum {max()} V</span></div>
            <div class="sg-action-row"><button type="submit" class="sg-primary" disabled={!controlsReady() || !valid() || unchanged()}>{pending() ? 'Menunggu alat…' : 'Terapkan target global'}</button>
              <span id="sg-voltage-help">{!allowed() ? 'Kontrol alat hanya untuk pengelola.' : grid()?.controlConfigured === false ? grid().controlUnavailableReason : !live() ? 'Kontrol menunggu telemetri aktif.' : !valid() ? `Masukkan ${min()}–${max()} V, maksimal 2 desimal.` : 'Perintah dikirim setelah tombol ditekan.'}</span></div>
          </form>
          <Show when={writeError()}><p class="sg-inline-error" role="alert">{writeError()}</p></Show>
          <Show when={grid()?.command}><div class={`sg-command sg-command-${grid().command.status}`} role="status"><strong>{grid().command.kind === 'target' ? `Target ${fmt(grid().command.value/100)} V` : `Reset FAULT ${sourceName(grid().command.value)}`}</strong><span>{grid().command.message}</span></div></Show>
        </div>
        <aside class="sg-confirmed"><span class="sg-eyebrow">TARGET TERBACA DARI HMI</span><div class="sg-target-number">{fmt(live() ? snapshot()?.targetVoltage : null)} <span>V</span></div>
          <p>{connectionText()}</p><div class="sg-limit"><span>Batas pengaturan</span><strong>24 V DC</strong></div><p class="sg-explain">Vout adalah tegangan keluar aktual dari tiap sumber. Nilainya dapat berbeda dari target global.</p></aside>
      </section>
      <section class="sg-card"><div class="sg-section-heading"><div><h2>Tren tegangan dan arus sumber</h2><p>Sampel setiap 5 detik selama halaman dibuka · maksimum 180 sampel · WIB</p></div>
        <div class="sg-tabs" role="group" aria-label="Parameter grafik"><For each={GRID_METRICS}>{item =>
          <button type="button" title={item.title} aria-pressed={metric() === item.key} classList={{ 'is-selected': metric() === item.key }} onClick={() => setMetric(item.key)}>{item.label}</button>
        }</For></div></div>
        <Show when={series().some(source => source.data.some(point => point.y != null))} fallback={<div class="sg-empty">Grafik menunggu sampel {parameter().title}.</div>}>
          <GridTrend series={series()} unit={parameter().unit} scopeLabel={`${parameter().title} PLTS, PLTMH, dan PLTB`} />
        </Show>
      </section>
    </Show>
  </div></ContentLayout>;
}
