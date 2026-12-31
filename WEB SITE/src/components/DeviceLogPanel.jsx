import ArchiveCsv from "~/components/ArchiveCsv";
import { batch, createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { db } from "~/lib/db";
import { DownloadIcon } from "~/components/icons";
import { DEVICE_LOG_INTERVAL_MS, deviceLogDate, deviceLogTime, formatLogNumber, fetchDeviceLogDay, downloadDeviceLogCsv } from "~/lib/device-log";

export default function DeviceLogPanel(props) {
  const { auth } = UseAuthCtx();
  const token = createMemo(() => auth()?.token);
  const [date, setDate] = createSignal(deviceLogDate());
  const [followToday, setFollowToday] = createSignal(true);
  const [before, setBefore] = createSignal(null);
  const [cursors, setCursors] = createSignal([]);
  const [rows, setRows] = createSignal([]);
  const [meta, setMeta] = createSignal(null);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [updatedAt, setUpdatedAt] = createSignal(null);
  const [exporting, setExporting] = createSignal(false);
  const [exportCount, setExportCount] = createSignal(0);
  const [exportError, setExportError] = createSignal("");
  let refresh = () => {}, exportController;

  const stopExport = () => { exportController?.abort(); exportController = undefined; setExporting(false); };
  const changeDate = (next, today = false) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
    batch(() => { stopExport(); setExportError(""); setFollowToday(today); setCursors([]); setBefore(null); setDate(next); });
  };

  createEffect(() => {
    const sessionToken = token(), plant = props.plant, selectedDate = date(), cursor = before(), today = followToday();
    let active = true, pending = false;
    const controller = new AbortController();
    setRows([]); setMeta(null); setUpdatedAt(null); setError(""); setLoading(false);
    const load = async () => {
      if (!active || pending || !sessionToken) return;
      if (today && deviceLogDate() !== selectedDate) { changeDate(deviceLogDate(), true); return; }
      pending = true; setLoading(true);
      try {
        const result = await db.log.devicePage({ token: sessionToken, plant, date: selectedDate, before: cursor, signal: controller.signal });
        if (!active) return;
        setRows(result.data); setMeta(result.meta); setUpdatedAt(result.meta.serverTime); setError("");
      } catch (failure) {
        if (active && !controller.signal.aborted) setError(failure.message || "Log belum dapat diperbarui.");
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    refresh = load;
    if (!sessionToken) setError("Masuk untuk membaca log alat yang tersimpan.");
    else load();
    const interval = sessionToken && cursor === null ? setInterval(load, DEVICE_LOG_INTERVAL_MS) : null;
    onCleanup(() => { active = false; controller.abort(); clearInterval(interval); });
  });
  // An export may outlive a filter/page request, but never a logout or unmount.
  createEffect(() => { token(); onCleanup(stopExport); });
  onCleanup(stopExport);

  const exportDay = async () => {
    if (exporting() || !token()) return;
    const controller = new AbortController(); exportController = controller;
    const selectedDate = date(), plant = props.plant, sessionToken = token();
    setExporting(true); setExportCount(0); setExportError("");
    try {
      const records = await fetchDeviceLogDay(db.log.devicePage, { token: sessionToken, plant, date: selectedDate, signal: controller.signal }, setExportCount);
      if (!controller.signal.aborted) downloadDeviceLogCsv(props.parameters, records, plant, selectedDate);
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(failure.message || "CSV belum dapat diunduh.");
    } finally {
      if (exportController === controller) { exportController = undefined; setExporting(false); }
    }
  };
  const newer = () => {
    const history = cursors();
    if (history.length) batch(() => { setBefore(history.at(-1)); setCursors(history.slice(0, -1)); });
  };
  const older = () => {
    if (meta()?.hasMore) batch(() => { setCursors((prev) => [...prev, before()]); setBefore(meta().nextBefore); });
  };
  const receiving = () => meta()?.latestReceivedAt != null && meta().serverTime - meta().latestReceivedAt < 8000;
  const buttonClass = "rounded-lg border border-sisgrid-line bg-white px-3 py-2 text-sm font-semibold text-sisgrid transition-colors hover:bg-sisgrid-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <section class="min-w-0 rounded-2xl border border-sisgrid-line bg-white p-4 font-poppins sm:p-5" aria-labelledby={`${props.plant}-log-title`} data-testid={`${props.plant}-device-log`}>
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id={`${props.plant}-log-title`} class="text-xl font-bold text-sisgrid-ink">Log Data {props.plant.toUpperCase()}</h2>
          <p class="mt-1 text-sm leading-relaxed text-gray-600">Pembacaan terbaru dicatat setiap 5 detik dan tersimpan meskipun halaman ditutup.</p>
        </div>
        <span class="rounded-full bg-sisgrid-bg px-3 py-1.5 text-sm font-semibold text-sisgrid">Interval 5 detik</span>
      </div>

      <div class="mt-4 flex flex-wrap items-end gap-2">
        <label class="flex flex-col gap-1 text-sm font-medium text-gray-700" for={`${props.plant}-log-date`}>
          Tanggal log (WIB)
          <input id={`${props.plant}-log-date`} type="date" value={date()} onChange={(event) => changeDate(event.currentTarget.value)} class="min-w-0 rounded-lg border border-sisgrid-line bg-white px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-sisgrid" />
        </label>
        <button type="button" class={buttonClass} onClick={() => changeDate(deviceLogDate(), true)}>Hari ini</button>
        <button type="button" class={buttonClass} onClick={() => refresh()} disabled={loading() || !token()}>Muat ulang log</button>
        <button type="button" class={`${buttonClass} inline-flex items-center gap-2 sm:ml-auto`} onClick={exportDay} disabled={exporting() || !rows().length || !token()}>
          <DownloadIcon class="h-4 w-4" />
          {exporting() ? `Mengunduh ${exportCount()} baris…` : "Unduh CSV tanggal ini"}
        </button>
        <ArchiveCsv plant={props.plant} token={token()} parameters={props.parameters} buttonClass={buttonClass}/>
      </div>

      <div class="mt-3 text-sm leading-relaxed" role="status" aria-live="polite">
        <Show when={error()} fallback={<p class="text-gray-600">{loading() && !rows().length ? "Memuat log tersimpan…" : receiving() ? "Menerima data alat." : "Menunggu pembacaan baru dari alat."} {before() === null ? "Tabel diperbarui setiap 5 detik." : "Sedang menampilkan halaman log yang lebih lama."}</p>}>
          <p class="rounded-lg bg-red-50 px-3 py-2 text-red-800">{error()} <Show when={error()?.startsWith("Sesi berakhir")}><a class="font-bold underline" href="/login?reauth=1">Masuk kembali</a></Show> {rows().length ? "Tabel tetap menampilkan hasil terakhir yang berhasil dimuat." : ""}</p>
        </Show>
        <Show when={meta()?.storageDelayed}><p class="mt-2 text-amber-800">Penyimpanan server tertunda. Sebagian pembacaan belum tampil pada log.</p></Show>
        <Show when={meta()?.droppedSamples > 0}><p class="mt-2 text-amber-800">Ada pembacaan yang tidak tersimpan selama gangguan server. Hubungi pengelola alat.</p></Show>
        <Show when={exportError()}><p class="mt-2 text-red-800">{exportError()}</p></Show>
      </div>

      <div class="mt-4 overflow-x-auto rounded-xl border border-sisgrid-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-sisgrid" role="region" aria-label={`Tabel log ${props.plant.toUpperCase()}, geser untuk melihat semua parameter`} tabindex="0">
        <table class="w-full min-w-[820px] border-collapse text-sm tabular-nums">
          <caption class="sr-only">Log data {props.plant.toUpperCase()} tanggal {date()}, interval 5 detik, waktu Indonesia Barat</caption>
          <thead class="bg-sisgrid-bg text-sisgrid">
            <tr>
              <th scope="col" class="whitespace-nowrap px-4 py-3 text-left font-semibold">Waktu log (WIB)</th>
              <For each={props.parameters}>{(parameter) => <th scope="col" class="px-4 py-3 text-right font-semibold">{parameter.label}<span class="mt-0.5 block whitespace-nowrap font-normal">{parameter.chartUnit}</span></th>}</For>
            </tr>
          </thead>
          <tbody>
            <For each={rows()} fallback={<tr><td colspan={props.parameters.length + 1} class="px-4 py-10 text-center text-gray-500">{loading() ? "Memuat data…" : error() ? "Log belum tersedia untuk ditampilkan." : "Belum ada log pada tanggal ini. Data dicatat setelah alat mengirim pembacaan."}</td></tr>}>
              {(row) => <tr class="border-t border-sisgrid-line text-gray-700 even:bg-slate-50/60">
                <td class="whitespace-nowrap px-4 py-3 font-medium" title={`Diterima server: ${deviceLogTime(row.receivedAt)} WIB`}>{deviceLogTime(row.recordedAt).slice(11)}</td>
                <For each={props.parameters}>{(parameter) => <td class="whitespace-nowrap px-4 py-3 text-right">{formatLogNumber(row.readings[parameter.key], parameter.decimals ?? 2)}</td>}</For>
              </tr>}
            </For>
          </tbody>
        </table>
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p class="text-gray-600">Halaman {cursors().length + 1} · {rows().length} baris<Show when={updatedAt()}> · Diperbarui {deviceLogTime(updatedAt()).slice(11)} WIB</Show></p>
        <div class="flex flex-wrap gap-2" role="group" aria-label={`Navigasi log ${props.plant.toUpperCase()}`}>
          <button type="button" class={buttonClass} disabled={!cursors().length || loading()} onClick={newer}>Lebih baru</button>
          <button type="button" class={buttonClass} disabled={!meta()?.hasMore || loading()} onClick={older}>Lebih lama</button>
          <Show when={cursors().length}><button type="button" class={buttonClass} onClick={() => batch(() => { setCursors([]); setBefore(null); })}>Terbaru</button></Show>
        </div>
      </div>
      <p class="mt-3 text-sm leading-relaxed text-gray-500">Tanda — berarti sensor tidak tersedia. Interval tanpa data baru dilewati. CSV memuat seluruh log pada tanggal terpilih saat unduhan dimulai.</p>
    </section>
  );
}
