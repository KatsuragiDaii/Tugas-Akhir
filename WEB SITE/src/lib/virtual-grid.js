// Browser-local teaching model: nine ideal resistors connected in parallel.
// This module has no transport, credentials, or knowledge of hardware registers.
export const VIRTUAL_LIMITS = Object.freeze({ voltage: [0, 24], resistance: [6, 120], heatmapMax: 24, maxRecords: 30 });
export const VIRTUAL_CLUSTERS = Object.freeze(['A', 'B', 'C']);
export const VIRTUAL_LOADS = Object.freeze(VIRTUAL_CLUSTERS.flatMap(cluster => [1, 2, 3].map(n =>
  Object.freeze({ id: `${cluster}${n}`, cluster, name: `Beban ${cluster}${n}` }))));
export const HEAT_STOPS = Object.freeze(['#2563eb', '#06b6d4', '#22c55e', '#f59e0b', '#ef4444']);

const validNumber = (value, [min, max]) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
export const validResistance = value => validNumber(value, VIRTUAL_LIMITS.resistance);
export const validVirtualVoltage = value => validNumber(value, VIRTUAL_LIMITS.voltage);

export function createVirtualGrid() {
  return { voltage: 12, powerOn: true, loads: Object.fromEntries(VIRTUAL_LOADS.map((load, i) =>
    [load.id, { enabled: true, resistance: [12, 24, 48][i % 3] }])) };
}
export function updateVirtualLoad(state, id, patch) {
  if (!VIRTUAL_LOADS.some(load => load.id === id)) throw new Error('Beban tidak dikenal.');
  if (patch.resistance !== undefined && !validResistance(patch.resistance)) throw new Error('Resistansi harus 6–120 Ω.');
  if (patch.enabled !== undefined && typeof patch.enabled !== 'boolean') throw new Error('Status beban tidak valid.');
  return { ...state, loads: { ...state.loads, [id]: { ...state.loads[id], ...patch } } };
}
export function applyVirtualPreset(state, preset) {
  if (!['balanced', 'dominant', 'off'].includes(preset)) throw new Error('Skenario tidak dikenal.');
  return { ...state, loads: Object.fromEntries(VIRTUAL_LOADS.map((load, i) => [load.id, {
    enabled: preset !== 'off', resistance: preset === 'dominant'
      ? (load.cluster === 'A' ? [6, 12, 24] : [48, 72, 96])[i % 3]
      : [12, 24, 48][i % 3],
  }])) };
}
export function calculateVirtualGrid(state) {
  if (!validVirtualVoltage(state.voltage) || typeof state.powerOn !== 'boolean') throw new Error('Catu virtual tidak valid.');
  return calculateLoads(state, state.powerOn ? state.voltage : 0);
}
// Measured register voltage is not clamped to the 24 V command limit.
export function calculateMeasuredGrid(state, voltage) {
  if (typeof voltage !== 'number' || !Number.isFinite(voltage) || voltage < 0 || voltage > 655.35) throw new Error('Tegangan pengukuran tidak valid.');
  return calculateLoads({ ...state, powerOn: true, voltage }, voltage);
}
function calculateLoads(state, voltage) {
  const loads = VIRTUAL_LOADS.map(definition => {
    const config = state.loads[definition.id];
    if (!config || !validResistance(config.resistance) || typeof config.enabled !== 'boolean') throw new Error('Konfigurasi beban tidak valid.');
    const energized = state.powerOn && config.enabled && voltage > 0;
    const current = config.enabled ? voltage / config.resistance : 0;
    const power = voltage * current;
    return { ...definition, ...config, energized, voltage: config.enabled ? voltage : 0, current, power,
      color: heatColor(power, energized) };
  });
  const totalPower = loads.reduce((sum, load) => sum + load.power, 0);
  const totalCurrent = loads.reduce((sum, load) => sum + load.current, 0);
  const conductance = loads.reduce((sum, load) => sum + (load.enabled ? 1 / load.resistance : 0), 0);
  const clusters = VIRTUAL_CLUSTERS.map(id => {
    const members = loads.filter(load => load.cluster === id);
    const power = members.reduce((sum, load) => sum + load.power, 0);
    return { id, loads: members, power, current: members.reduce((sum, load) => sum + load.current, 0),
      share: totalPower > 0 ? power / totalPower * 100 : 0, enabledCount: members.filter(load => load.enabled).length };
  });
  return { voltage, setVoltage: state.voltage, powerOn: state.powerOn, loads, clusters, totalPower, totalCurrent,
    equivalentResistance: conductance > 0 ? 1 / conductance : null, energizedCount: loads.filter(load => load.energized).length };
}
export function heatColor(power, energized = true) {
  if (!energized) return '#64748b';
  const fraction = Math.max(0, Math.min(1, Number.isFinite(power) ? power / VIRTUAL_LIMITS.heatmapMax : 0));
  const t = fraction * (HEAT_STOPS.length - 1);
  const index = Math.min(HEAT_STOPS.length - 2, Math.floor(t));
  const a = parseInt(HEAT_STOPS[index].slice(1), 16), b = parseInt(HEAT_STOPS[index + 1].slice(1), 16);
  const channel = shift => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * (t - index));
  return '#' + [channel(16), channel(8), channel(0)].map(n => n.toString(16).padStart(2, '0')).join('');
}
export function captureVirtualTrial(state, label, at = Date.now()) {
  const result = calculateVirtualGrid(state);
  // Freeze a deep snapshot so later resistance/voltage edits do not rewrite trials.
  return { ...result, label: String(label || 'Percobaan').slice(0, 80), at,
    loads: result.loads.map(load => ({ ...load })), clusters: result.clusters.map(cluster => ({ ...cluster, loads: cluster.loads.map(load => ({ ...load })) })) };
}
const csvCell = value => {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};
export function virtualTrialsCsv(records) {
  const rows = [['Percobaan', 'Waktu_ISO', 'Cluster', 'Beban', 'Catu_aktif', 'Sakelar_beban', 'Target_V', 'Tegangan_beban_V', 'Resistansi_ohm', 'Arus_A', 'Daya_W', 'Total_cluster_W', 'Total_sistem_W']];
  for (const record of records) for (const load of record.loads) rows.push([record.label, new Date(record.at).toISOString(), load.cluster, load.id,
    record.powerOn ? 1 : 0, load.enabled ? 1 : 0, record.setVoltage, load.voltage, load.resistance, load.current, load.power,
    record.clusters.find(cluster => cluster.id === load.cluster).power, record.totalPower]);
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
