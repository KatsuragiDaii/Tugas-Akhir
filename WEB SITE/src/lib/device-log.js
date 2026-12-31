export const DEVICE_LOG_INTERVAL_MS = 5000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MAX_DAILY_ROWS = 86400000 / DEVICE_LOG_INTERVAL_MS;

export const deviceLogDate = (time = Date.now()) => new Date(time + WIB_OFFSET_MS).toISOString().slice(0, 10);
export const deviceLogTime = (time) => Number.isFinite(time)
  ? new Date(time + WIB_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ")
  : "—";
export const formatLogNumber = (value, decimals = 2) => typeof value === "number" && Number.isFinite(value) ? value.toFixed(decimals) : "—";

const csvCell = (value) => {
  // Device-provided text must not become a spreadsheet formula. Numeric values
  // remain numeric, including negative measurements.
  let text = String(value ?? "");
  if (typeof value === "string" && /^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
export function buildDeviceLogCsv(parameters, records) {
  const header = ["No", "Waktu log (WIB)", "Diterima server (WIB)", "Waktu alat (asli)", ...parameters.map((p) => `${p.label} (${p.chartUnit})`)];
  const rows = [...records].sort((a, b) => a.recordedAt - b.recordedAt).map((row, index) => [
    index + 1, deviceLogTime(row.recordedAt), deviceLogTime(row.receivedAt), row.terminalTime ?? "",
    ...parameters.map((p) => typeof row.readings[p.key] === "number" && Number.isFinite(row.readings[p.key]) ? row.readings[p.key] : ""),
  ]);
  return "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// Read a complete selected day in bounded, stable cursor pages. Newer incoming
// rows cannot shift older pages; export is a snapshot starting at the first page.
export async function fetchDeviceLogDay(fetchPage, params, onProgress = () => {}) {
  const records = [], seen = new Set();
  let before;
  for (let page = 0; page < 90; page++) {
    if (params.signal?.aborted) throw Object.assign(new Error("Unduhan dibatalkan."), { name: "AbortError" });
    const result = await fetchPage({ ...params, limit: 200, before });
    for (const row of result.data) {
      if (!seen.has(row.recordedAt)) { seen.add(row.recordedAt); records.push(row); }
    }
    if (records.length > MAX_DAILY_ROWS) throw new Error("Jumlah baris log harian melebihi batas interval 5 detik.");
    onProgress(records.length);
    if (!result.meta.hasMore) return records;
    const cursor = result.meta.nextBefore;
    if (!Number.isSafeInteger(cursor) || cursor <= 0 || (before !== undefined && cursor >= before)) throw new Error("Halaman log tidak dapat dilanjutkan. Coba unduh kembali.");
    before = cursor;
  }
  throw new Error("Unduhan log terlalu panjang. Coba unduh kembali.");
}

export function downloadDeviceLogCsv(parameters, records, plant, date) {
  const url = URL.createObjectURL(new Blob([buildDeviceLogCsv(parameters, records)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${plant}-log-5-detik_${date}.csv`;
  document.body.appendChild(link);
  link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
