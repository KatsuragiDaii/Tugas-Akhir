import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { openSmartGridStream } from "~/lib/smartgrid-stream";
import { gridIsFresh, canReadGrid } from "~/lib/smartgrid";
import ActivityPanel from "./ActivityPanel";

const metrics = [
  { key: "vin", label: "Tegangan masuk", unit: " V", chartUnit: "V", icon: "bolt", decimals: 2 },
  { key: "vout", label: "Tegangan keluar", unit: " V", chartUnit: "V", icon: "bolt", decimals: 2 },
  { key: "iout", label: "Arus keluar", unit: " mA", chartUnit: "mA", icon: "bolt", decimals: 3 },
];

export default function PlantGridReadings(props) {
  const { auth } = UseAuthCtx();
  const token = createMemo(() => canReadGrid(auth()?.role) && auth()?.token);
  const [frame, setFrame] = createSignal();
  const [history, setHistory] = createSignal([]);
  const [message, setMessage] = createSignal("");
  const [clock, setClock] = createSignal(Date.now());
  const fresh = () => gridIsFresh(frame()?.grid, clock() - frame()?.at);
  const latest = () => history().at(-1);
  const name = props.plant.toUpperCase();
  createEffect(() => {
    const session = token();
    setHistory([]); setFrame(null);
    if (!session) { setMessage("Masuk untuk melihat data Smartgrid."); return; }
    let previous;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    const close = openSmartGridStream({
      token: session,
      onStatus(status, text) {
        setMessage(text);
        if (status !== "connected") setFrame(null);
      },
      onState({grid}, at) {
        const now = Date.now();
        const snap = grid.snapshot;
        const source = snap?.sources.find(s => s.key === props.plant);
        setClock(now);
        setFrame(source ? {grid, at} : null);
        if (!source || !gridIsFresh(grid, now - at)) return;
        const id = [snap.sequence, snap.terminalTime, snap.receivedAt].join("/");
        if (id === previous) return;
        previous = id;
        const point = {...source, iout:Number.isFinite(source.iout)?source.iout*1000:null, t: Math.round(at - grid.ageMs)};
        setHistory(rows => [...rows, point].slice(-3600));
      }
    });
    onCleanup(() => { clearInterval(timer); close(); });
  });
  return (
    <section class="flex flex-col gap-4" aria-label={"Smartgrid " + name}>
      <div class="rounded-2xl border border-sisgrid-line bg-white p-5">
        <h2 class="text-xl font-bold">Pengukuran {name} dari Smartgrid</h2>
        <p class="mt-1 text-sm" role="status">
          {message() || (fresh() ? "Data aktif" : latest() ? "Data tertunda" : "Menunggu data Smartgrid")}
          {latest() && " · Terakhir diterima " + new Date(latest().t).toLocaleTimeString("id-ID", {timeZone:"Asia/Jakarta"}) + " WIB"}
        </p>
        <p class="mt-2 text-sm text-gray-600">
          {props.stale ? "Mode alat dipertahankan sambil menunggu sensor langsung." : props.online ? "Sensor alat dan kontrol tersedia di panel alat." :
            "Menunggu data langsung dari alat untuk " + (props.plant === "pltb" ? "kecepatan angin dan putaran turbin" : "debit, tekanan, dan putaran turbin") + ". Kontrol tetap dalam simulasi."}
          {" "}Log alat hanya mencatat kiriman langsung.
        </p>
      </div>
      <Show when={latest()}>
        <ActivityPanel parameters={metrics} defaultKey="vout" readings={() => fresh() ? latest() : {}}
          history={history} title={"Smartgrid · " + name} ariaLabel={"Listrik " + name}
          selectId={props.plant + "-grid-metric"} filePrefix={props.plant + "-smartgrid"} />
      </Show>
    </section>
  );
}
