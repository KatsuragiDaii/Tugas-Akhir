import { SMARTGRID_SOURCES, gridIsFresh } from './smartgrid.js';

export const CLUSTER_IDS = Object.freeze(['A', 'B', 'C']);
export const SOURCE_REGISTERS = Object.freeze({
  0: { vout: 40006, iout: 40007 },
  1: { vout: 40016, iout: 40017 },
  2: { vout: 40026, iout: 40027 },
});
export const GENERATOR_NODES = Object.freeze(CLUSTER_IDS.flatMap(cluster => SMARTGRID_SOURCES.map(source => Object.freeze({
  ...source, id: `${cluster}-${source.key}`, sourceId: source.id, cluster, registers: SOURCE_REGISTERS[source.id],
}))));
export const HEAT_STOPS = Object.freeze(['#2563eb', '#06b6d4', '#22c55e', '#f59e0b', '#ef4444']);
export const MAX_MEASUREMENTS = 30;

const numeric = (value, max) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
export function clusterState(state, id) {
  if (state?.schemaVersion !== 2 || !Array.isArray(state.clusters)) return null;
  const matches = state.clusters.filter(cluster => cluster.id === id);
  return matches.length === 1 ? matches[0] : null;
}
export function clusterIsLive(state, id, elapsedMs = 0, error = '') {
  return !error && gridIsFresh(clusterState(state, id), elapsedMs);
}
export function clusterConnection(cluster, live, error = '') {
  return error ? 'API tidak terhubung' : !cluster ? 'Menunggu data' : !cluster.configured ? 'Belum dikonfigurasi'
    : cluster.telemetryError ? 'Data tidak valid' : live ? 'Telemetri aktif' : cluster.connected === false ? 'Broker terputus'
    : cluster.snapshot ? 'Data kedaluwarsa' : 'Menunggu data alat';
}
export function brokerConnectionInfo(state, error = '') {
  if (error) return { connected: false, label: 'API tidak terhubung', message: 'Status broker belum dapat diperiksa karena API tidak terjangkau.', error: '' };
  const broker = state?.broker;
  if (!broker || broker.configured == null) return { connected: false, label: 'Menunggu status broker', message: 'Menunggu informasi sambungan dari server.', error: '' };
  if (!broker.configured) return { connected: false, label: 'Broker belum dikonfigurasi', message: 'Pengelola perlu melengkapi pengaturan broker pada server.', error: broker.error || '' };
  const connected = broker.connected === true;
  return { connected, label: connected ? 'Broker MQTT terhubung' : ['connecting', 'reconnecting'].includes(broker.status) ? 'Menghubungkan broker' : 'Broker MQTT terputus',
    message: connected ? 'Koneksi broker aktif. Pengukuran sumber mengikuti paket terbaru dari HMI/ESP32.' : 'Pembacaan alat menunggu sambungan broker dan paket pengukuran baru.',
    error: broker.error || '' };
}
export function measurementColor(value, maximum, available = true) {
  if (!available || !Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) return '#64748b';
  const t = Math.max(0, Math.min(1, value / maximum)) * 4;
  const i = Math.min(3, Math.floor(t));
  const a = parseInt(HEAT_STOPS[i].slice(1), 16), b = parseInt(HEAT_STOPS[i + 1].slice(1), 16);
  return '#' + [16, 8, 0].map(shift => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * (t - i)).toString(16).padStart(2, '0')).join('');
}

// Every reading belongs to exactly one ESP32. No fallback to another cluster,
// simulated current, summed voltage, or setpoint-as-measurement is permitted.
export function readGeneratorGrid(state, elapsedMs = 0, error = '', metric = 'vout') {
  if (!['vout', 'iout'].includes(metric)) throw new Error('Parameter harus tegangan atau arus.');
  const clusters = CLUSTER_IDS.map(id => {
    const device = clusterState(state, id), live = clusterIsLive(state, id, elapsedMs, error);
    const nodes = GENERATOR_NODES.filter(node => node.cluster === id).map(node => {
      const matches = device?.snapshot?.sources?.filter(source => source.id === node.sourceId) || [];
      const source = matches.length === 1 ? matches[0] : null;
      const statusAvailable = Boolean(live && source && [0, 1, 2].includes(source.status));
      const voltageAvailable = statusAvailable && numeric(source.vout, 655.35);
      const currentAvailable = statusAvailable && numeric(source.iout, 65.535);
      return { ...node, available: voltageAvailable && currentAvailable, statusAvailable,
        recordable: statusAvailable && (voltageAvailable || currentAvailable),
        vout: voltageAvailable ? source.vout : null, iout: currentAvailable ? source.iout : null,
        status: statusAvailable ? source.status : null };
    });
    return { id, live, connection: clusterConnection(device, live, error), nodes,
      receivedAt: live ? device.snapshot.receivedAt : null, sequence: live ? device.snapshot.sequence : null };
  });
  const nodes = clusters.flatMap(cluster => cluster.nodes);
  const maximum = metric === 'vout' ? 24 : Math.max(1, ...nodes.map(node => node.iout ?? 0));
  for (const node of nodes) node.heatColor = measurementColor(node[metric], maximum, node.statusAvailable && node.status !== 0);
  return { clusters, nodes, metric, maximum, unit: metric === 'vout' ? 'V' : 'A' };
}

export function captureClusterMeasurement(state, id, elapsedMs, error, label, at = Date.now()) {
  const cluster = readGeneratorGrid(state, elapsedMs, error).clusters.find(item => item.id === id);
  if (!cluster?.live || !cluster.nodes.every(node => node.recordable)) throw new Error('Pencatatan memerlukan pembacaan terbaru ketiga pembangkit pada cluster terpilih.');
  return { label: String(label || 'Pengukuran').slice(0, 80), at, cluster: id,
    receivedAt: cluster.receivedAt, sequence: cluster.sequence,
    sources: cluster.nodes.map(node => ({ id: node.sourceId, name: node.name, vout: node.vout, iout: node.iout, status: node.status })) };
}
export function generatorMeasurementsCsv(records) {
  const cell = value => { let text = String(value ?? ''); if (/^\s*[=+\-@]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; };
  const rows = [['Pengukuran', 'Waktu_catat_ISO', 'Cluster_ESP32', 'Waktu_telemetri_ISO', 'Urutan_paket', 'Pembangkit', 'ID_pembangkit', 'Vout_V', 'Iout_A', 'Status']];
  for (const record of records) for (const source of record.sources) rows.push([record.label, new Date(record.at).toISOString(), record.cluster,
    new Date(record.receivedAt).toISOString(), record.sequence, source.name, source.id, source.vout, source.iout, source.status]);
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
