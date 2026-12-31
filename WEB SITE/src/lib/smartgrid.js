export const SMARTGRID_SOURCES = [
  { id: 1, key: 'plts', name: 'PLTS', type: 'Tenaga surya', color: '#b77918' },
  { id: 0, key: 'pltmh', name: 'PLTMH', type: 'Tenaga mikrohidro', color: '#167e92' },
  { id: 2, key: 'pltb', name: 'PLTB', type: 'Tenaga bayu', color: '#6b72b6' },
];
export const canManageGrid = role => ['root', 'admin', 'dosen', 'asisten'].includes(role);
export const canReadGrid = role => ['root', 'admin', 'dosen', 'asisten', 'praktikan', 'plts', 'pltmh', 'pltb'].includes(role);
export const formatGridValue = (value, digits = 2) => typeof value === 'number' && Number.isFinite(value)
  ? value.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';
export const sourceName = id => SMARTGRID_SOURCES.find(s => s.id === id)?.name || 'Tidak diketahui';
export const gridStatus = status => ({ 0: 'OFF', 1: 'ONLINE', 2: 'FAULT' }[status] || 'Belum ada data');
export const isGridPending = command => ['publishing', 'waiting'].includes(command?.status);
export function validGridTarget(value, min = 5, max = 24) {
  if (typeof value === 'string' && !/^\d+(?:\.\d{1,2})?$/.test(value)) return false;
  const n = Number(value);
  return (typeof value === 'string' || typeof value === 'number') && Number.isFinite(n) && n >= min && n <= max && Math.abs(n * 100 - Math.round(n * 100)) < 1e-7;
}
export function gridIsFresh(state, elapsedMs = 0) {
  return Boolean(state?.configured && state?.connected && state?.online && state?.snapshot && !state.telemetryError &&
    Number.isFinite(state.ageMs) && state.ageMs >= 0 && Number.isFinite(elapsedMs) && Number.isFinite(state.limits?.staleAfterMs) &&
    state.limits.staleAfterMs > 0 && state.ageMs + Math.max(0, elapsedMs) < state.limits.staleAfterMs);
}
// Five-second buckets, no duplicate cached packets; null points mark outages.
export function appendGridHistory(rows, snapshot, fresh, timestamp, maxPoints = 180) {
  const last = rows.at(-1);
  const bucket = Math.floor(timestamp / 5000);
  if (last?.bucket === bucket) return rows;
  if (!fresh) {
    if (!last || last.gap) return rows;
    return [...rows, { bucket, time: timestamp, gap: true }].slice(-maxPoints);
  }
  const lastSample = [...rows].reverse().find(row => !row.gap);
  if (!snapshot || (lastSample?.sequence === snapshot.sequence && lastSample?.time === snapshot.receivedAt)) return rows;
  return [...rows, { bucket, time: snapshot.receivedAt, sequence: snapshot.sequence, sources: snapshot.sources }].slice(-maxPoints);
}
export function gridSeries(rows, metric) {
  return SMARTGRID_SOURCES.map(source => ({ name: source.name,
    data: rows.map(row => ({ x: row.time, y: row.gap ? null : row.sources.find(s => s.id === source.id)?.[metric] ?? null })) }));
}
export const gridTime = timestamp => timestamp == null ? '—' : new Date(timestamp).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });
