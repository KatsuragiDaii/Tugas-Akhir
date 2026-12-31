import {toMA,unitFor} from "./current-units.mjs";
import { createMemo } from "solid-js";
import { SOCKET_TAG } from "~/json/socket-tag-json";
import { PLTMH_TAG } from "~/json/pltmh-tag-json";
import { createLiveSource, num } from "~/lib/live-source";
import { turbineFlag } from "./pltmh-interlock.js";
import { pumpLevel, PUMP_MAX_LEVEL } from "./pltmh-pump.js";

const F = PLTMH_TAG.field;

// Pembacaan live PLTMH dari socket (sumber yang sama dengan halaman PLTMH sebelumnya).
// Harus dipanggil di dalam komponen (memakai context).
//
//   online()   -> true bila alat mengirim data dalam 8 detik terakhir
//   device()   -> { pumpLevel: 0..10 | null, pumpFraction: 0..1, turbines: { ... } }
//                 keadaan pompa dan solenoid turbin yang dilaporkan alat (0 / false selama belum ada data)
//   readings() -> { flow, voltage, current, pressure, rpm, power }
//                 semuanya 0 selama belum ada data; power (W) = voltage x current (mA) / 1000
//   history()  -> riwayat pembacaan untuk grafik dan CSV, lihat createLiveSource
export function createPltmhLive() {

    const { payload, connected, hasData, ageMs, fresh, online, readings, history } = createLiveSource(SOCKET_TAG.pltmh, (p) => {
        const voltage = num(p[F.voltage]);
        const current = toMA(num(p[F.current]),unitFor("pltmh"));
        return {
            flow: num(p[F.flow]),
            voltage,
            current,
            pressure: num(p[F.pressure]),
            rpm: num(p[F.rpm]),
            power: voltage * current / 1000,
        };
    });

    const device = createMemo(() => {
        const p = payload() || {};
        const level = pumpLevel(p[F.pumpStep] ?? p[F.pumpSpeed]);
        const flags = {
            pelton: turbineFlag(p[F.pelton]),
            crossFlow: turbineFlag(p[F.crossFlow]),
            kaplan: turbineFlag(p[F.kaplan]),
            francis: turbineFlag(p[F.francis]),
        };
        return {
            sample: p,
            pumpLevel: level,
            pumpFraction: (level ?? 0) / PUMP_MAX_LEVEL,
            turbinesKnown: Object.values(flags).every((flag) => flag !== null),
            turbineStates: flags,
            turbines: Object.fromEntries(Object.entries(flags).map(([key, flag]) => [key, flag === true])),
        };
    });

    return { connected, hasData, ageMs, fresh, online, device, readings, history };
}
