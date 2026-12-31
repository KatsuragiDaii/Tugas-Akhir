import PlantConnection from "~/components/PlantConnection";
import PlantGridReadings from "~/components/PlantGridReadings";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import PageHeader from "~/components/PageHeader";
import { DropIcon } from "~/components/icons";
import PltmhModelViewer from "~/components/simulator/PltmhModelViewer";
import SpeedControl from "~/components/control/SpeedControl";
import SimToggle from "~/components/control/SimToggle";
import ActivityPanel from "~/components/ActivityPanel";
import DeviceLogPanel from "~/components/DeviceLogPanel";
import { UseAuthCtx } from "~/context/auth.context";
import { UseDataCtx } from "~/context/data.context";
import { CONTROL_IDS } from "~/json/pltmh-parts-json";
import { DEFAULT_PARAMETER, PLTMH_PARAMETERS } from "~/json/pltmh-parameter-json";
import { PLTMH_TAG } from "~/json/pltmh-tag-json";
import { SOCKET_TAG } from "~/json/socket-tag-json";
import { focusControl } from "~/lib/focus-control";
import { createPltmhLive } from "~/lib/pltmh-live";
import { nextPumpLevel, PUMP_MAX_LEVEL } from "~/lib/pltmh-pump.js";
import { activeTurbineKeys, canToggleTurbine, NO_TURBINE_ON, toggleSimulationTurbine, turbineCommandValue, turbineRequestConfirmed } from "~/lib/pltmh-interlock.js";

const TURBINE_BUTTONS = [
  { key: "pelton", label: "Pelton", command: PLTMH_TAG.command.pelton },
  { key: "crossFlow", label: "Cross Flow", command: PLTMH_TAG.command.crossFlow },
  { key: "kaplan", label: "Kaplan", command: PLTMH_TAG.command.kaplan },
  { key: "francis", label: "Francis", command: PLTMH_TAG.command.francis },
];

// Halaman /pltmh: simulator PLTMH di kiri, kontrol di kanan, parameter dan grafik di bawahnya.
//
// Kontrol punya dua mode, tergantung apakah alat sedang mengirim data:
//  - alat online     : tombol mengirim perintah ke alat (sama seperti halaman lama), dan model 3D
//                      serta tampilan tombol mengikuti keadaan yang dilaporkan alat
//  - alat belum kirim: kontrol hanya mengubah simulasi 3D, tidak ada perintah yang dikirim
export default function ContentPLTMH() {

  const { auth } = UseAuthCtx();
  const { command } = UseDataCtx();
  const live = createPltmhLive();

  // Keadaan mode simulasi
  const [simPump, setSimPump] = createSignal(0);
  const [simTurbines, setSimTurbines] = createSignal(NO_TURBINE_ON);
  const [pendingTurbine, setPendingTurbine] = createSignal(null);
  const [turbineTimedOut, setTurbineTimedOut] = createSignal(false);
  const [pendingPump, setPendingPump] = createSignal(null);
  const [pumpNote, setPumpNote] = createSignal("");
  const [commandNote, setCommandNote] = createSignal("");
  let confirmationTimer;
  let pumpTimer;
  let mounted = true;
  onCleanup(() => { mounted = false; clearTimeout(confirmationTimer); clearTimeout(pumpTimer); });

  // Keadaan yang ditampilkan: dari alat bila online, kalau tidak dari simulasi
  const pumpLevel = () => live.hasData() ? live.device().pumpLevel : simPump();
  const pumpFraction = () => (pumpLevel() ?? 0) / PUMP_MAX_LEVEL;
  const turbines = () => live.hasData() ? live.device().turbineStates : simTurbines();
  const turbineOn = (key) => turbines()[key] === true;
  const allowed = (key) => canToggleTurbine(turbines(), key, {
    pending: live.hasData() && !!pendingTurbine(),
    known: !live.hasData() || live.device().turbinesKnown,
  });
  const activeKeys = () => activeTurbineKeys(turbines());
  const turbineLabel = (key) => TURBINE_BUTTONS.find((button) => button.key === key)?.label;
  const interlockNote = () => {
    if (live.hasData() && pendingTurbine() && turbineTimedOut()) return `Status ${turbineLabel(pendingTurbine().key)} belum terkonfirmasi. Matikan turbin tersebut melalui tombol pemulihan sebelum memilih jenis lain.`;
    if (live.hasData() && pendingTurbine()) return `Menunggu konfirmasi ${turbineLabel(pendingTurbine().key)} ${pendingTurbine().expected ? "menyala" : "mati"}. Kontrol turbin dikunci sementara.`;
    if (live.hasData() && !live.device().turbinesKnown) return "Status turbin belum lengkap. Turbin yang diketahui aktif dapat dimatikan; menyalakan turbin menunggu status lengkap dari alat.";
    if (activeKeys().length > 1) return "Alat melaporkan lebih dari satu turbin aktif. Matikan turbin yang tidak digunakan; penambahan turbin dan animasi aliran dihentikan.";
    if (activeKeys().length === 1) return `${turbineLabel(activeKeys()[0])} aktif. Matikan terlebih dahulu untuk memilih jenis turbin lain.`;
    return "Hanya satu jenis turbin dapat menyala. Pilih Pelton, Cross Flow, Kaplan, atau Francis.";
  };

  createEffect(() => {
    if (!live.online() || !turbineRequestConfirmed(pendingTurbine(), live.device())) return;
    clearTimeout(confirmationTimer);
    setPendingTurbine(null);
    setTurbineTimedOut(false);
    setCommandNote("");
  });

  createEffect(() => {
    const request = pendingPump();
    const device = live.device();
    if (!live.online() || !request || device.sample === request.sample || device.pumpLevel !== request.expected) return;
    clearTimeout(pumpTimer);
    setPendingPump(null);
    setPumpNote("");
  });

  const send = (tag, value = "1") => command(SOCKET_TAG.pltmh, { tag, value }, auth().token);

  const changePump = async (direction) => {
    if (live.hasData() && !live.fresh()) return;
    const next = nextPumpLevel(pumpLevel(), direction);
    if (next === null || next === pumpLevel() || (live.hasData() && pendingPump())) return;
    if (!live.hasData()) { setSimPump(next); return; }
    const request = { expected: next, sample: live.device().sample };
    setPumpNote("");
    setPendingPump(request);
    clearTimeout(pumpTimer);
    pumpTimer = setTimeout(() => {
      if (!mounted || pendingPump() !== request) return;
      setPendingPump(null);
      setPumpNote("Perubahan tingkat belum terkonfirmasi. Angka tetap mengikuti data alat; perintah tidak diulang otomatis.");
    }, 12000);
    try {
      const result = await send(direction > 0 ? PLTMH_TAG.command.pumpUp : PLTMH_TAG.command.pumpDown);
      if (mounted && pendingPump() === request && result?.error) {
        clearTimeout(pumpTimer);
        setPendingPump(null);
        setPumpNote("Perintah pompa ditolak server. Tingkat mengikuti data terakhir dari alat.");
      }
    } catch {
      if (mounted && pendingPump() === request) setPumpNote("Pengiriman perintah pompa belum dapat dipastikan. Menunggu pembaruan alat.");
    }
  };

  const sendTurbine = async (button, expected) => {
    if (!live.fresh()) return;
    const previousRequest = pendingTurbine();
    const request = { key: button.key, expected, sample: live.device().sample };
    clearTimeout(confirmationTimer);
    setCommandNote("");
    setTurbineTimedOut(false);
    setPendingTurbine(request);
    confirmationTimer = setTimeout(() => {
      if (mounted && pendingTurbine() === request) {
        setTurbineTimedOut(true);
        setCommandNote("Konfirmasi belum diterima. Tombol pemulihan mengirim OFF; tidak ada pengiriman ulang otomatis.");
      }
    }, 12000);
    try {
      const result = await send(button.command, turbineCommandValue(expected));
      // An explicit API rejection permits another attempt. A successful HTTP response
      // is not a valve acknowledgement; wait for the reported state from the device.
      if (mounted && pendingTurbine() === request && result?.error) {
        clearTimeout(confirmationTimer);
        setPendingTurbine(previousRequest);
        setTurbineTimedOut(!!previousRequest);
        setCommandNote(previousRequest
          ? "Perintah pemulihan ditolak server. Matikan kembali turbin melalui tombol pemulihan sebelum memilih jenis lain."
          : "Perintah ditolak server. Status turbin mengikuti data terakhir dari alat.");
      }
    } catch {
      if (mounted && pendingTurbine() === request) {
        setCommandNote("Pengiriman belum dapat dipastikan. Kontrol turbin menunggu konfirmasi status alat.");
      }
    }
  };

  const toggleTurbine = (button) => {
    // Guard rapid clicks as well as the visible disabled state.
    if (!allowed(button.key)) return;
    if (!live.hasData()) {
      setSimTurbines((state) => toggleSimulationTurbine(state, button.key));
      return;
    }
    return sendTurbine(button, !turbineOn(button.key));
  };

  const recoverTurbine = () => {
    if (!live.hasData() || !pendingTurbine() || !turbineTimedOut()) return;
    const button = TURBINE_BUTTONS.find(({ key }) => key === pendingTurbine().key);
    // Explicit OFF is safe to repeat, unlike a toggle pulse. Require a new
    // reported OFF sample before enabling any other turbine.
    return sendTurbine(button, false);
  };

  const reset = () => {
    if (live.hasData()) return;
    setSimPump(0);
    setSimTurbines(NO_TURBINE_ON);
  };

  return (
    <div class="font-poppins text-sisgrid-ink animate-in fade-in duration-500 flex flex-col gap-5 px-2 py-5 sm:px-6">

      <PageHeader
        title="Pembangkit Listrik Tenaga Mikro Hidro"
        icon={<DropIcon class="w-11 h-11 lg:w-14 lg:h-14" />}
      />

      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,342px)]">

        <section class="rounded-3xl border-2 border-sisgrid-line bg-white p-6" aria-labelledby="sim-title">
          <h2 id="sim-title" class="text-2xl font-bold">Simulator 3D</h2>
          <div class="mt-3">
            <PltmhModelViewer
              state={{
                pump: pumpFraction(),
                pelton: turbineOn("pelton"),
                crossFlow: turbineOn("crossFlow"),
                kaplan: turbineOn("kaplan"),
                francis: turbineOn("francis"),
              }}
              onSelect={(part) => focusControl(CONTROL_IDS[part?.control])}
            />
          </div>
        </section>

        <section class="flex flex-col gap-4 rounded-3xl border-2 border-sisgrid-line bg-white p-6" aria-labelledby="ctl-title">
          <h2 id="ctl-title" class="text-[26px] font-bold leading-tight">Kontrol PLTMH</h2>

          <PlantConnection live={live} />
          <fieldset disabled={live.hasData() && !live.online()} class="flex min-w-0 flex-col gap-4 disabled:opacity-60">
          <SpeedControl
            id={CONTROL_IDS.pump}
            decreaseLabel="Kurangi tingkat pompa"
            increaseLabel="Tambah tingkat pompa"
            label="Tingkat Pompa"
            valueText={`${pumpLevel() ?? "—"} / ${PUMP_MAX_LEVEL}`}
            percent={pumpFraction() * 100}
            minDisabled={pumpLevel() === null || pumpLevel() === 0 || (live.hasData() && !!pendingPump())}
            maxDisabled={pumpLevel() === null || pumpLevel() === PUMP_MAX_LEVEL || (live.hasData() && !!pendingPump())}
            onDecrease={() => changePump(-1)}
            onIncrease={() => changePump(1)}
          />
          <p class="text-xs leading-relaxed text-gray-700" role="status">
            {live.hasData() && pendingPump()
              ? `Menunggu konfirmasi tingkat ${pendingPump().expected} dari alat.`
              : pumpLevel() === null ? "Tingkat pompa belum tersedia. Menunggu nilai 0–10 dari alat." : "0 = berhenti · Tingkat 1–10 · Setiap klik mengubah 1 tingkat."}
          </p>
          <Show when={live.hasData() && pumpNote()}>
            <p role="status" class="text-xs leading-relaxed text-amber-800">{pumpNote()}</p>
          </Show>

          <p id="pltmh-interlock-note" role="status" class="rounded-lg border border-sisgrid-line bg-sisgrid-bg px-3 py-2 text-xs leading-relaxed text-gray-700" data-testid="pltmh-interlock-note">
            {interlockNote()}
          </p>
          <Show when={live.hasData() && commandNote()}>
            <p role="status" class="text-xs leading-relaxed text-amber-800">{commandNote()}</p>
          </Show>
          <Show when={live.hasData() && pendingTurbine() && turbineTimedOut()}>
            <button type="button" onClick={recoverTurbine} class="rounded-lg bg-sisgrid-maroon px-4 py-3 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid-maroon">
              Matikan {turbineLabel(pendingTurbine()?.key)} untuk pemulihan
            </button>
          </Show>

          {TURBINE_BUTTONS.map((button) => (
            <SimToggle
              id={CONTROL_IDS[button.key]}
              label={button.label}
              checked={turbineOn(button.key)}
              disabled={!allowed(button.key)}
              describedBy="pltmh-interlock-note"
              onChange={() => toggleTurbine(button)}
            />
          ))}

          <button
            type="button"
            onClick={reset}
            disabled={live.hasData()}
            title={live.hasData() ? "Hanya untuk mode simulasi; saat terhubung ke alat, atur lewat tombol di atas" : undefined}
            class="rounded-lg bg-sisgrid-maroon px-4 py-3 text-[15px] font-bold text-white transition hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sisgrid-maroon disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100"
          >
            Reset Simulasi
          </button>
          </fieldset>
        </section>
      </div>

      {/* Parameter live dari alat (kartu + grafik); terpisah dari kontrol di atas */}
      <PlantGridReadings plant="pltmh" online={live.online()} stale={live.hasData() && !live.online()} />
      {live.history().length > 0 && <ActivityPanel
        parameters={PLTMH_PARAMETERS}
        defaultKey={DEFAULT_PARAMETER}
        readings={() => live.hasData() ? live.readings() : {}}
        history={live.history}
        title="PLTMH Activity"
        ariaLabel="Parameter PLTMH"
        selectId="pltmh-activity-metric"
        filePrefix="pltmh-activity"
      />}

      <DeviceLogPanel plant="pltmh" parameters={PLTMH_PARAMETERS} />
    </div>
  );
}
