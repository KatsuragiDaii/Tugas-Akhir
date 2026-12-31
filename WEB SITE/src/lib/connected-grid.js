import { createVirtualGrid, calculateMeasuredGrid } from './virtual-grid.js';
import { gridIsFresh, sourceName } from './smartgrid.js';

// A selected converter Vout is an explicit teaching reference, not a bus sensor.
export function connectedReference(state, sourceId, elapsedMs = 0, error = '') {
  const unavailable = reason => ({ ready: false, reason, sourceId, name: sourceName(sourceId), voltage: null });
  if (error) return unavailable('Koneksi API terputus. Praktikum menunggu data alat terbaru.');
  if (!state) return unavailable('Menunggu koneksi dan pembacaan alat.');
  if (!state.configured) return unavailable('Koneksi Smart Grid belum dikonfigurasi pada server.');
  if (!state.connected) return unavailable('Koneksi alat terputus. Praktikum dihentikan sementara.');
  if (state.telemetryError) return unavailable('Data alat tidak valid. Menunggu paket pengukuran yang valid.');
  if (!gridIsFresh(state, elapsedMs)) return unavailable('Data alat sudah kedaluwarsa. Menunggu pembacaan baru.');
  if (![0, 1, 2].includes(sourceId)) return unavailable('Pilih pembangkit ONLINE sebagai acuan tegangan aktual.');
  const source = state.snapshot.sources?.find(item => item.id === sourceId);
  if (!source || ![0, 1, 2].includes(source.status)) return unavailable('Status pembangkit acuan belum valid.');
  if (source.status !== 1) return unavailable(`${sourceName(sourceId)} ${source.status === 2 ? 'FAULT' : 'OFF'}. Praktikum menunggu sumber ONLINE.`);
  if (state.snapshot.overloadSource === sourceId) return unavailable(`${sourceName(sourceId)} melaporkan overload. Praktikum dihentikan sementara.`);
  if (typeof source.vout !== 'number' || !Number.isFinite(source.vout) || source.vout < 0 || source.vout > 655.35) return unavailable('Pengukuran Vout tidak valid.');
  return { ready: true, reason: 'Terhubung ke pengukuran alat', sourceId, name: sourceName(sourceId), voltage: source.vout,
    source: { ...source }, receivedAt: state.snapshot.receivedAt, sequence: state.snapshot.sequence, targetVoltage: state.snapshot.targetVoltage };
}

export function calculateConnectedGrid(config, reference) {
  if (reference.ready) return { ...calculateMeasuredGrid(config, reference.voltage), available: true };
  const idle = calculateMeasuredGrid(config || createVirtualGrid(), 0);
  // Unknown data must not masquerade as a measured zero or a local fallback.
  const loads = idle.loads.map(load => ({ ...load, voltage: null, current: null, power: null }));
  return { ...idle, available: false, voltage: null, setVoltage: null, totalCurrent: null, totalPower: null, energizedCount: null,
    loads, clusters: idle.clusters.map(cluster => ({ ...cluster, current: null, power: null, share: null,
      loads: loads.filter(load => load.cluster === cluster.id) })) };
}

export function captureConnectedTrial(config, reference, label, at = Date.now()) {
  if (!reference.ready) throw new Error('Pencatatan membutuhkan pengukuran alat yang aktif.');
  return { ...calculateConnectedGrid(config, reference), label: String(label || 'Percobaan').slice(0, 80), at,
    reference: { ...reference, source: { ...reference.source } } };
}
const cell = value => {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};
export function connectedTrialsCsv(records) {
  const rows = [['Percobaan', 'Waktu_catat_ISO', 'Sumber_acuan', 'Waktu_telemetri_ISO', 'Urutan_telemetri', 'Vout_aktual_V',
    'Iout_sumber_aktual_A', 'Target_alat_V', 'Cluster', 'Beban_simulasi', 'Sakelar_simulasi', 'R_simulasi_ohm',
    'V_beban_perhitungan_V', 'I_beban_perhitungan_A', 'P_beban_perhitungan_W', 'Total_cluster_perhitungan_W', 'Total_perhitungan_W']];
  for (const trial of records) for (const load of trial.loads) rows.push([trial.label, new Date(trial.at).toISOString(), trial.reference.name,
    new Date(trial.reference.receivedAt).toISOString(), trial.reference.sequence, trial.reference.voltage, trial.reference.source.iout,
    trial.reference.targetVoltage, load.cluster, load.id, load.enabled ? 1 : 0, load.resistance, load.voltage, load.current, load.power,
    trial.clusters.find(cluster => cluster.id === load.cluster).power, trial.totalPower]);
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
