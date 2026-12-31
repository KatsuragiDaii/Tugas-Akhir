import { createMemo, createSignal, For, Show } from "solid-js";
import Simulator3D from "./Simulator3D";
import { createPvModel, PV_CAMERA, PV_REFERENCE_PAGES } from "./pv-model";
import { PLTS_PARTS } from "~/json/plts-parts-json";

const INTERNAL_PARTS = new Set([
  "Panel surya", "Bingkai panel", "Dudukan panel", "Poros panel", "Aktuator kemiringan",
  "Motor penggerak", "Lampu simulator", "Rak lampu", "Dudukan lampu", "Junction box",
  "Kabel panel", "Rangka panel",
]);

// Satu rakitan utuh. Pintu dan transparansi hanya mengubah presentasi, bukan keadaan alat.
export default function PltsModelViewer(props) {
  const [doorsOpen, setDoorsOpen] = createSignal(false);
  const [cabinetTransparent, setCabinetTransparent] = createSignal(false);
  const [showReference, setShowReference] = createSignal(false);
  const [rendererStatus, setRendererStatus] = createSignal("loading");
  const camera = createMemo(() => doorsOpen()
    ? { ...PV_CAMERA, bounds: [[-1.58, 0, -1.18], [1.58, 2.65, 1.18]] }
    : PV_CAMERA);
  const selectPart = (part) => {
    // Pilihan komponen dalam menyingkapnya lewat transparansi tanpa melepas bagian lain.
    if (INTERNAL_PARTS.has(part?.name)) setCabinetTransparent(true);
    props.onSelect?.(part);
  };
  const buttonClass = (active) => `rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid ${active ? "border-sisgrid bg-sisgrid text-white" : "border-sisgrid-line bg-white text-sisgrid hover:bg-sisgrid-bg"}`;

  return (
    <div class="flex flex-col gap-3">
      <p class="text-sm leading-relaxed text-gray-600" data-testid="plts-assembly-note">
        Kabinet, panel PV, mekanisme kemiringan, lima lampu, dan HMI terpasang sebagai satu alat. Buka pintu atau aktifkan transparansi untuk melihat bagian dalam.
      </p>
      <Show when={rendererStatus() === "ready"}>
        <div role="group" aria-label="Inspeksi alat PLTS" class="flex flex-wrap gap-2">
          <button type="button" aria-pressed={doorsOpen()} onClick={() => setDoorsOpen((open) => !open)} class={buttonClass(doorsOpen())}>
            {doorsOpen() ? "Tutup pintu samping" : "Buka pintu samping"}
          </button>
          <button type="button" aria-pressed={cabinetTransparent()} onClick={() => setCabinetTransparent((value) => !value)} class={buttonClass(cabinetTransparent())}>
            Kabinet transparan
          </button>
        </div>
        <p class="text-xs text-gray-500" aria-live="polite">
          Pintu {doorsOpen() ? "terbuka" : "tertutup"} · Transparansi {cabinetTransparent() ? "aktif" : "nonaktif"} · Seluruh komponen tetap terpasang
        </p>
      </Show>

      <Simulator3D
        class="h-[420px] sm:h-[510px]"
        createModel={createPvModel}
        camera={camera()}
        parts={PLTS_PARTS}
        ariaLabel="Satu model alat PLTS lengkap, gabungan tampilan luar dan potongan 1 sampai 4 pada PDF"
        state={{ ...props.state, doorsOpen: doorsOpen(), cabinetTransparent: cabinetTransparent() }}
        onSelect={selectPart}
        onStatus={setRendererStatus}
        fallback={() => (
          <img src="/models/plts-reference/page-1.png" alt="Referensi tampilan luar alat PLTS dari PDF; gambar statis" class="h-full w-full object-contain p-3" />
        )}
      />

      <details class="rounded-xl border border-sisgrid-line bg-sisgrid-bg/40 px-3 py-2 text-xs text-gray-600" onToggle={(event) => setShowReference(event.currentTarget.open)}>
        <summary class="cursor-pointer font-semibold text-sisgrid focus-visible:outline focus-visible:outline-2 focus-visible:outline-sisgrid">Acuan PDF untuk satu model alat</summary>
        <Show when={showReference()}>
          <p class="mt-3 leading-relaxed">Tampilan luar dan potongan 1–4 dipakai bersama untuk menyusun bagian luar dan bagian dalam alat yang sama.</p>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <For each={PV_REFERENCE_PAGES}>{(page) => (
              <figure class="rounded-lg border border-sisgrid-line bg-white p-2">
                <img src={`/models/plts-reference/page-${page.page}.png`} alt={`Acuan ${page.label}`} loading="lazy" class="w-full rounded" />
                <figcaption class="mt-1 font-medium">{page.label} · halaman {page.page}</figcaption>
              </figure>
            )}</For>
          </div>
          <p class="mt-3"><a href="/models/plts-reference/design-3d-plts.pdf" target="_blank" rel="noopener noreferrer" class="font-semibold text-sisgrid underline">Buka PDF lengkap</a></p>
          <p class="mt-2 leading-relaxed">PDF tidak mencantumkan ukuran; proporsi dan detail kecil merupakan pendekatan visual. Status kipas dan pemanas ditampilkan lewat indikator HMI, bukan penetapan letak fisik komponennya.</p>
        </Show>
      </details>
    </div>
  );
}
