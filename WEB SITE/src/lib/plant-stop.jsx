import { createSignal, onCleanup } from "solid-js";
import { stopPlant } from "./plant-stop.js";

export function createPlantStop(live, controls, send, simulate, blocked = () => false) {
  const [busy, setBusy] = createSignal(false);
  const [note, setNote] = createSignal("");
  let disposed = false;
  onCleanup(() => { disposed = true; });
  const disabled = () => busy() || (live.hasData() && (!live.online() || blocked()));
  async function reset() {
    if (disabled()) return;
    if (!live.hasData()) {
      simulate();
      setNote("Simulasi diatur ke nol. Tidak ada perintah ke alat.");
      return;
    }
    setBusy(true);
    setNote("");
    try {
      await stopPlant({
        controls, read: live.device, fresh: () => !disposed && live.fresh(),
        progress: setNote,
        send: async (tag, value) => {
          let timer;
          try {
            return await Promise.race([send(tag, value), new Promise((_, reject) => {
              timer = setTimeout(() => reject(Error("Waktu pengiriman habis.")), 12000);
            })]);
          } finally { clearTimeout(timer); }
        },
      });
      setNote("Semua kontrol terbaca nol atau OFF. Sensor tetap menampilkan pengukuran aktual.");
    } catch (error) {
      if (!disposed) setNote("Reset belum tuntas. " + error.message + " Periksa alat sebelum mencoba lagi.");
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  return { busy, disabled, reset, note };
}

export function StopButton(props) {
  return <>
    <button type="button" onClick={props.stop.reset} disabled={props.stop.disabled()}
      class="rounded-lg bg-sisgrid-maroon px-4 py-3 text-[15px] font-bold text-white hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
      {props.stop.busy() ? "Menghentikan…" : "Stop/Reset"}
    </button>
    <p role="status" class="text-xs leading-relaxed text-sisgrid-ink">{props.stop.note() || (props.live.hasData()
      ? props.live.online() ? "Atur kontrol alat ke nol. Tetap di halaman ini hingga selesai." : "Menunggu data terbaru dari alat."
      : "Hanya simulasi. Belum ada data alat.")}</p>
  </>;
}
