import { createSignal, For, Show } from "solid-js";
import Simulator3D from "./Simulator3D";
import { createWindModel, WIND_CAMERA, WIND_INLET_CAMERA, WIND_OUTLET_CAMERA, WIND_REFERENCE_PAGES } from "./wind-model";
import { PLTB_PARTS } from "~/json/pltb-parts-json";

// Inspection controls are local presentation state; device commands stay in the page.
export default function PltbModelViewer(props) {
  const [view, setView] = createSignal("whole");
  const [ductTransparent, setDuctTransparent] = createSignal(false);
  const [showFlow, setShowFlow] = createSignal(true);
  const [showReference, setShowReference] = createSignal(false);
  const [rendererStatus, setRendererStatus] = createSignal("loading");
  const cameras = { whole: WIND_CAMERA, inlet: WIND_INLET_CAMERA, outlet: WIND_OUTLET_CAMERA };
  const selectPart = (part) => {
    if (["Kipas saluran keluar", "Motor kipas", "Pelindung kipas"].includes(part?.name)) setView("outlet");
    else if (["Corong masuk", "Kisi corong masuk"].includes(part?.name)) setView("inlet");
    else if (["Turbin angin", "Generator turbin", "Ekor turbin"].includes(part?.name)) setView("whole");
    props.onSelect?.(part);
  };
  const buttonClass = (active) => `rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid ${active ? "border-sisgrid bg-sisgrid text-white" : "border-sisgrid-line bg-white text-sisgrid hover:bg-sisgrid-bg"}`;
  return (
    <div class="flex flex-col gap-3">
      <p class="text-sm leading-relaxed text-gray-600" data-testid="pltb-assembly-note">
        Corong masuk, ruang uji, turbin, kipas penghisap, dan meja kontrol tersusun sebagai satu alat. Putar model untuk memeriksa seluruh rakitan.
      </p>
      <Show when={rendererStatus() === "ready"}>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Inspeksi alat PLTB">
          <button type="button" class={buttonClass(view() === "whole")} aria-pressed={view() === "whole"} onClick={() => setView("whole")}>Tampak utuh</button>
          <button type="button" class={buttonClass(view() === "inlet")} aria-pressed={view() === "inlet"} onClick={() => setView("inlet")}>Dari corong masuk</button>
          <button type="button" class={buttonClass(view() === "outlet")} aria-pressed={view() === "outlet"} onClick={() => setView("outlet")}>Dari kipas</button>
          <button type="button" class={buttonClass(ductTransparent())} aria-pressed={ductTransparent()} onClick={() => setDuctTransparent((value) => !value)}>Saluran transparan</button>
          <button type="button" class={buttonClass(showFlow())} aria-pressed={showFlow()} onClick={() => setShowFlow((value) => !value)}>Jejak aliran udara</button>
        </div>
        <p class="text-xs leading-relaxed text-gray-500" aria-live="polite">
          {showFlow() ? "Jejak biru mengalir dari corong masuk menuju kipas ketika kipas aktif. " : "Jejak aliran disembunyikan. "}
          Kecepatan animasi disederhanakan; RPM dan kecepatan angin tetap dibaca pada panel monitoring.
        </p>
      </Show>
      <Simulator3D
        class="h-[430px] sm:h-[530px]"
        createModel={createWindModel}
        camera={cameras[view()]}
        parts={PLTB_PARTS}
        ariaLabel="Model satu alat PLTB lengkap berdasarkan tiga halaman PDF"
        state={{ ...props.state, ductTransparent: ductTransparent(), showFlow: showFlow() }}
        onSelect={selectPart}
        onStatus={setRendererStatus}
        fallback={() => <img src="/models/pltb-reference/page-1.png" alt="Gambar referensi tampak luar alat PLTB dari PDF; gambar statis" class="h-full w-full object-contain p-3" />}
      />
      <details class="rounded-xl border border-sisgrid-line bg-sisgrid-bg/40 px-3 py-2 text-xs text-gray-600" onToggle={(event) => setShowReference(event.currentTarget.open)}>
        <summary class="cursor-pointer font-semibold text-sisgrid focus-visible:outline focus-visible:outline-2 focus-visible:outline-sisgrid">Acuan PDF untuk satu model PLTB</summary>
        <Show when={showReference()}>
          <p class="mt-3 leading-relaxed">Tampak luar dan gambar potongan pada ketiga halaman menjadi acuan bagian-bagian alat yang sama. Semua bagian tetap terpasang saat sudut pandang atau transparansi diubah.</p>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <For each={WIND_REFERENCE_PAGES}>{(page) => <figure class="rounded-lg border border-sisgrid-line bg-white p-2">
              <img src={`/models/pltb-reference/page-${page.page}.png`} alt={`Acuan PLTB: ${page.label}`} loading="lazy" class="w-full rounded" />
              <figcaption class="mt-1 font-medium">{page.label} · halaman {page.page}</figcaption>
            </figure>}</For>
          </div>
          <p class="mt-3"><a href="/models/pltb-reference/design-3d-pltb.pdf" target="_blank" rel="noopener noreferrer" class="font-semibold text-sisgrid underline">Buka PDF lengkap PLTB</a></p>
          <p class="mt-2 leading-relaxed">PDF tidak mencantumkan dimensi atau spesifikasi komponen. Proporsi, profil bilah, kisi, dan detail kecil merupakan rekonstruksi visual, bukan gambar kerja berskala atau simulasi aerodinamika.</p>
        </Show>
      </details>
    </div>
  );
}
