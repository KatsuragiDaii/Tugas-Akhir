import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import ContentLayout from '~/partials/layout/content.layout';
import PageHeader from '~/components/PageHeader';
import { GridIcon } from '~/components/icons';
import GridTrend from '~/components/smartgrid/GridTrend';
import DistributionLab from '~/components/smartgrid/DistributionLab';
import BrokerConnection from '~/components/smartgrid/BrokerConnection';
import { UseAuthCtx } from '~/context/auth.context';
import { smartgridApi } from '~/lib/smartgrid-api';
import { distributionIsLive } from '~/lib/distribution-grid';
import { clusterConnection } from '~/lib/generator-grid';
import { canManageGrid, canReadGrid, formatGridValue as fmt, sourceName, validGridTarget, isGridPending, appendGridHistory, gridSeries, gridTime } from '~/lib/smartgrid';
import '~/components/smartgrid/smartgrid.css';

export default function SmartGrid() {
  const { auth } = UseAuthCtx();
  const [state,setState] = createSignal(null), [fetchedAt,setFetchedAt] = createSignal(0), [clock,setClock] = createSignal(Date.now());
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
  const connectionText = () => clusterConnection(grid(),live(),error());
  const series = createMemo(() => gridSeries(history(),metric()));
  let controller, session = 0;

  function accept(value, requestedAt) {
    if (value?.schemaVersion !== 3 || !value.grid || value.distribution?.mode !== 'planning') throw new Error('Perbarui API dan frontend bersama untuk susunan tiga sumber dan tiga cluster tujuan.');
    if (!state() || value.serverTime >= state().serverTime) {
      setState(value); setFetchedAt(requestedAt); setClock(Date.now());
      if (!edited() && Number.isFinite(value.grid.snapshot?.targetVoltage)) setDraft(value.grid.snapshot.targetVoltage.toFixed(2));
    }
  }
  
  createEffect(() => {
    const token = auth()?.token;
    if (!token || !readable()) return;
    const currentSession = ++session, active = new AbortController(); controller = active;
    setDraft(''); setEdited(false); setWriteError(''); setError('');
    let polling = false, disposed = false;
    const poll = async () => {
      if (polling) return; polling = true;
      try { const requestedAt = Date.now(), value = await smartgridApi.state(token,active.signal); if (!disposed) { accept(value,requestedAt); setError(''); } }
      catch (e) { if (!disposed) setError(e.message); }
      finally { polling = false; }
    };
    void poll();
    const pollTimer = setInterval(poll,2000), clockTimer = setInterval(() => setClock(Date.now()),500);
    const historyTimer = setInterval(() => { const now = Date.now(); setHistory(rows => appendGridHistory(rows,snapshot(),live(now-fetchedAt()),now)); },5000);
    onCleanup(() => { disposed = true; active.abort(); clearInterval(pollTimer); clearInterval(clockTimer); clearInterval(historyTimer);
      if (session === currentSession) { session++; setState(null); setHistory([]); setSending(false); } });
  });

  async function send(kind,value) {
    if (!allowed() || grid()?.controlConfigured !== true || !live(Date.now()-fetchedAt()) || pending()) return;
    if (kind === 'target' && (!validGridTarget(value,min(),max()) || value === snapshot().targetVoltage)) return;
    if (kind === 'reset' && snapshot().sources.find(s => s.id === value)?.status !== 2) return;
    const currentSession = session; setSending(true); setWriteError('');
    try { const at = Date.now(), valueRead = await smartgridApi[kind](auth().token,value,controller?.signal); if (currentSession === session) accept(valueRead,at); }
    catch (e) { if (currentSession === session) setWriteError(e.message); }
    finally { if (currentSession === session) setSending(false); }
  }

  const edit = value => { setDraft(value); setEdited(true); };
  return <ContentLayout bg="bg-sisgrid-bg"><div class="sg-page font-poppins">
    <PageHeader title="Smart Grid" icon={<GridIcon class="w-12 h-12" />} />
    <Show when={readable()} fallback={<div class="sg-notice sg-error">Akun ini belum memiliki akses Smart Grid.</div>}>
      <div class="sg-intro"><p>Tiga pembangkit sumber bersama. Susun pilihan sumber untuk Cluster A, B, dan C dengan acuan pengukuran alat.</p>
        <span class={`sg-pill ${live() ? 'sg-online' : 'sg-neutral'}`}>{connectionText()}</span></div>
      <Show when={error()}><div class="sg-notice sg-error" role="alert">{error()}</div></Show>
      <BrokerConnection state={state()} error={error()} />
      <Show when={grid() && !grid().configured}><p class="sg-notice">Topik data Smart Grid belum dikonfigurasi pada server.</p></Show>
      <Show when={grid()?.telemetryError}><p class="sg-notice sg-error" role="alert">{grid().telemetryError}</p></Show>
      <Show when={live() && snapshot()?.telemetryWarnings?.length}><div class="sg-notice" role="status"><For each={snapshot().telemetryWarnings}>{warning => <p>{warning}</p>}</For></div></Show>
      <Show when={snapshot() && !live()}><p class="sg-notice">Data terakhir: {gridTime(snapshot().receivedAt)} WIB. Pengukuran menunggu data baru; rencana sumber disimpan selama halaman ini dibuka.</p></Show>
      <DistributionLab state={state()} elapsedMs={clock()-fetchedAt()} fetchedAt={fetchedAt()} error={error()} canControl={controlsReady()} onReset={sourceId => void send('reset',sourceId)} />
      <section class="sg-regulation" aria-labelledby="sg-target-heading">
        <div class="sg-control"><span class="sg-eyebrow">KONTROL ALAT · TARGET GLOBAL</span><h2 id="sg-target-heading">Target tegangan pembangkit</h2>
          <p>Satu target untuk PLTS, PLTMH, dan PLTB. Pengaturan ini tidak memilih sambungan sumber ke Cluster A–C.</p>
          <form onSubmit={event => { event.preventDefault(); void send('target',Number(draft())); }}>
            <div class="sg-target-row"><label for="sg-voltage">Target baru <span>(V DC)</span></label>
              <input id="sg-voltage" type="number" inputmode="decimal" min={min()} max={max()} step="0.01" placeholder="—" value={draft()} disabled={!controlsReady()}
                aria-describedby="sg-voltage-help" aria-invalid={draft() !== '' && !valid()} onInput={e => edit(e.currentTarget.value)} /></div>
            <input type="range" class="sg-slider" aria-label="Atur target tegangan global" min={min()} max={max()} step="0.1" value={valid() ? Number(draft()) : min()}
              disabled={!controlsReady()} onInput={e => edit(Number(e.currentTarget.value).toFixed(2))} />
            <div class="sg-range-labels"><span>{min()} V</span><span>Maksimum {max()} V</span></div>
            <div class="sg-action-row"><button type="submit" class="sg-primary" disabled={!controlsReady() || !valid() || unchanged()}>{pending() ? 'Menunggu alat…' : 'Terapkan target global'}</button>
              <span id="sg-voltage-help">{!allowed() ? 'Kontrol alat hanya untuk pengelola.' : grid()?.controlConfigured === false ? grid().controlUnavailableReason : !live() ? 'Kontrol menunggu telemetri aktif.' : !valid() ? `Masukkan ${min()}–${max()} V, maksimal 2 desimal.` : 'Perintah dikirim setelah tombol ditekan.'}</span></div>
          </form>
          <Show when={writeError()}><p class="sg-inline-error" role="alert">{writeError()}</p></Show>
          <Show when={grid()?.command}><div class={`sg-command sg-command-${grid().command.status}`} role="status"><strong>{grid().command.kind === 'target' ? `Target ${fmt(grid().command.value/100)} V` : `Reset FAULT ${sourceName(grid().command.value)}`}</strong><span>{grid().command.message}</span></div></Show>
        </div>
        <aside class="sg-confirmed"><span class="sg-eyebrow">TARGET TERBACA DARI HMI</span><div class="sg-target-number">{fmt(live() ? snapshot()?.targetVoltage : null)} <span>V</span></div>
          <p>{connectionText()}</p><div class="sg-limit"><span>Batas pengaturan</span><strong>24 V DC</strong></div><p class="sg-explain">Setpoint adalah target; Vout dan Iout merupakan pengukuran sumber.</p></aside>
      </section>
      <section class="sg-sharing" aria-labelledby="sg-sharing-heading"><div><h2 id="sg-sharing-heading">Status pembangkit</h2><p>Indikator dari HMI/ESP32.</p></div>
        <div><span>Pembangkit overload</span><strong class={live() && [0,1,2].includes(snapshot()?.overloadSource) ? 'sg-alert-text' : ''}>{!live() || snapshot()?.overloadSource == null ? 'Belum diketahui' : snapshot().overloadSource === 99 ? 'Tidak ada overload' : sourceName(snapshot().overloadSource)}</strong></div>
        <div><span>Saran donor</span><strong>{!live() || snapshot()?.suggestedDonor == null ? 'Belum diketahui' : snapshot().suggestedDonor === 99 ? 'Tidak ada saran' : snapshot().suggestedDonor === 88 ? 'Semua pembangkit penuh' : sourceName(snapshot().suggestedDonor)}</strong></div>
        <p class="sg-sharing-note">Saran donor mengikuti alat. Status ini tidak mengonfirmasi pilihan sumber pada rencana Cluster A–C.</p>
      </section>
      <section class="sg-card"><div class="sg-section-heading"><div><h2>Tren tegangan dan arus sumber</h2><p>Sampel setiap 5 detik selama halaman dibuka · maksimum 180 sampel · WIB</p></div>
        <div class="sg-tabs" role="group" aria-label="Parameter grafik"><For each={[["vout","Tegangan"],["iout","Arus"]]}>{([key,name]) => <button type="button" aria-pressed={metric() === key} class={metric() === key ? 'is-selected' : ''} onClick={() => setMetric(key)}>{name}</button>}</For></div></div>
        <Show when={history().some(row => !row.gap)} fallback={<div class="sg-empty">Grafik menunggu sampel pengukuran sumber.</div>}><GridTrend series={series()} unit={metric() === 'vout' ? 'V' : 'A'} scopeLabel="sumber bersama PLTS, PLTMH, dan PLTB" /></Show>
      </section>
    </Show>
  </div></ContentLayout>;
}
