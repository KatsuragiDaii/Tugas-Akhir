import { createSignal, For, Show } from "solid-js";
import Simulator3D from "./Simulator3D";
import { createHydroModel, HYDRO_CAMERA, HYDRO_REAR_CAMERA, HYDRO_REFERENCE_PAGES, TURBINES } from "./hydro-model";
import { PLTMH_PARTS } from "~/json/pltmh-parts-json";

// All controls here affect presentation only. Device commands stay in the page.
export default function PltmhModelViewer(props) {
  const [rear, setRear] = createSignal(false);
  const [panelTransparent, setPanelTransparent] = createSignal(false);
  const [showFlow, setShowFlow] = createSignal(true);
  const [showReference, setShowReference] = createSignal(false);
  const [rendererStatus, setRendererStatus] = createSignal("loading");
  const selectPart = (part) => {
    if (["Pompa", "Reservoir", "Pipa utama", "Permukaan air"].includes(part?.name) || part?.name?.startsWith("Katup ")) setRear(true);
    else if (TURBINES.some((turbine) => turbine.name === part?.name)) setRear(false);
    props.onSelect?.(part);
  };
  const buttonClass = (active) => `rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid ${active ? "border-sisgrid bg-sisgrid text-white" : "border-sisgrid-line bg-white text-sisgrid hover:bg-sisgrid-bg"}`;

  return (
    <div class="flex flex-col gap-3">
      <p class="text-sm leading-relaxed text-gray-600" data-testid="pltmh-assembly-note">
        Empat rumah turbin, rangka, kabinet kontrol, pipa, pompa, dan bak belakang tersusun sebagai satu alat. Putar model untuk memeriksa seluruh rakitan.
      </p>
      <Show when={rendererStatus() === "ready"}>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Inspeksi alat PLTMH">
          <button type="button" class={buttonClass(!rear())} aria-pressed={!rear()} onClick={() => setRear(false)}>Dari depan</button>
          <button type="button" class={buttonClass(rear())} aria-pressed={rear()} onClick={() => setRear(true)}>Dari belakang</button>
          <button type="button" class={buttonClass(panelTransparent())} aria-pressed={panelTransparent()} onClick={() => setPanelTransparent((value) => !value)}>Panel transparan</button>
          <button type="button" class={buttonClass(showFlow())} aria-pressed={showFlow()} onClick={() => setShowFlow((value) => !value)}>Jejak aliran air</button>
        </div>
        <p class="text-xs leading-relaxed text-gray-500" aria-live="polite">
          {showFlow() ? "Jejak biru mengikuti pompa dan satu turbin yang aktif. " : "Jejak aliran disembunyikan. "}
          Seluruh bagian tetap terpasang; gerak rotor merupakan ilustrasi, bukan pembacaan RPM.
        </p>
      </Show>
      <Simulator3D
        class="h-[430px] sm:h-[530px]"
        createModel={createHydroModel}
        camera={rear() ? HYDRO_REAR_CAMERA : HYDRO_CAMERA}
        parts={PLTMH_PARTS}
        ariaLabel="Model satu alat PLTMH lengkap berdasarkan lima halaman PDF"
        state={{ ...props.state, panelTransparent: panelTransparent(), showFlow: showFlow() }}
        onSelect={selectPart}
        onStatus={setRendererStatus}
        fallback={() => <img src="/models/pltmh-reference/page-1.png" alt="Gambar referensi depan dan belakang alat PLTMH dari PDF; gambar statis" class="h-full w-full object-contain p-3" />}
      />
      <details class="rounded-xl border border-sisgrid-line bg-sisgrid-bg/40 px-3 py-2 text-xs text-gray-600" onToggle={(event) => setShowReference(event.currentTarget.open)}>
        <summary class="cursor-pointer font-semibold text-sisgrid focus-visible:outline focus-visible:outline-2 focus-visible:outline-sisgrid">Acuan PDF untuk satu model PLTMH</summary>
        <Show when={showReference()}>
          <p class="mt-3 leading-relaxed">Kelima halaman dipakai bersama untuk menyusun bagian depan, belakang, samping, dan jalur pipa alat yang sama.</p>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <For each={HYDRO_REFERENCE_PAGES}>{(page) => <figure class="rounded-lg border border-sisgrid-line bg-white p-2">
              <img src={`/models/pltmh-reference/page-${page.page}.png`} alt={`Acuan PLTMH: ${page.label}`} loading="lazy" class="w-full rounded" />
              <figcaption class="mt-1 font-medium">{page.label} · halaman {page.page}</figcaption>
            </figure>}</For>
          </div>
          <p class="mt-3"><a href="/models/pltmh-reference/design-3d-pltmh.pdf" target="_blank" rel="noopener noreferrer" class="font-semibold text-sisgrid underline">Buka PDF lengkap PLTMH</a></p>
          <p class="mt-2 leading-relaxed">PDF tidak memuat dimensi atau label jenis turbin. Proporsi, detail sudu, dan pemetaan jenis turbin mengikuti bentuk yang terlihat pada gambar. Data pengukuran tetap berasal dari monitoring alat.</p>
        </Show>
      </details>
    </div>
  );
}
