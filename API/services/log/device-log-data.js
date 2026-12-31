const INTERVAL_MS = 5000;
const TIMEZONE = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const PLANTS = Object.freeze({
    monitoring32122: { plant: "plts", fields: require("../realtime/json/pv.json") },
    pltb: { plant: "pltb", fields: require("../realtime/json/pltb.json") },
    pltmh: { plant: "pltmh", fields: require("../realtime/json/pltmh.json") },
});

const numberOrNull = (value) => {
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && !value.trim()) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

// Read original MQTT fields, before ValueGenerator can synthesize demo values.
// Missing sensors remain null; a real zero is a valid reading.
function normalizePacket(group, data) {
    const config = Object.prototype.hasOwnProperty.call(PLANTS, group) ? PLANTS[group] : null;
    if (!config || !data || typeof data !== "object" || Array.isArray(data)) return null;
    const raw = Object.fromEntries(config.fields.map(({ attr, field }) => [attr, numberOrNull(data[field])]));
    const voltage = raw.voltage === null ? null : config.plant === "pltb" ? raw.voltage / 100 : raw.voltage;
    const current = raw.current;
    const product = voltage !== null && current !== null ? voltage * current : null;
    const power = Number.isFinite(product) ? product : null;
    const readings = config.plant === "plts"
        ? { temperature: raw.temperature, humidity: raw.humidity, light: raw.pv_lux, voltage, current, power }
        : config.plant === "pltb"
            ? { windSpeed: raw.windSpeed, voltage, current, rpm: raw.turbinRotation, power, fanStep: raw.fanStep }
            : { flow: raw.flow, voltage, current, pressure: raw.Pressure, rpm: raw.rpm, power };
    // Command-only packets do not create measurements (fanStep is a control).
    if (!Object.entries(readings).some(([key, value]) => key !== "fanStep" && value !== null)) return null;
    return {
        plant: config.plant, readings,
        terminalTime: typeof data._terminalTime === "string" ? data._terminalTime.slice(0, 100) : null,
    };
}

const dateInWib = (time = Date.now()) => new Date(time + WIB_OFFSET_MS).toISOString().slice(0, 10);
function parseLogQuery(query, now = Date.now()) {
    if (!["plts", "pltb", "pltmh"].includes(query.plant)) throw new Error("Pembangkit tidak valid.");
    const date = query.date === undefined ? dateInWib(now) : query.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Tanggal harus berformat YYYY-MM-DD.");
    const midnight = Date.parse(`${date}T00:00:00+07:00`);
    if (!Number.isFinite(midnight) || dateInWib(midnight) !== date) throw new Error("Tanggal tidak valid.");
    const integer = (value, fallback, max) => {
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error("Parameter halaman tidak valid.");
        const number = Number(value);
        if (!Number.isSafeInteger(number) || number < 1 || number > max) throw new Error("Parameter halaman di luar batas.");
        return number;
    };
    return {
        plant: query.plant, date, from: midnight, to: midnight + 86400000,
        limit: integer(query.limit, 20, 200),
        before: integer(query.before, null, Number.MAX_SAFE_INTEGER),
    };
}

module.exports = { INTERVAL_MS, TIMEZONE, normalizePacket, parseLogQuery, dateInWib };
