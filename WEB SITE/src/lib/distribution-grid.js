import { SMARTGRID_SOURCES, gridIsFresh } from './smartgrid.js';
import { measurementColor } from './generator-grid.js';

export const DESTINATIONS = Object.freeze(['A', 'B', 'C']);
export const SOURCE_NODES = Object.freeze(SMARTGRID_SOURCES.map(source => Object.freeze({...source, id:source.key, sourceId:source.id})));
export const GRID_METRICS = [
  { key:'vin', label:'Vin', title:'tegangan masuk', unit:'V', digits:2 },
  { key:'vout', label:'Vout', title:'tegangan keluar', unit:'V', digits:2 },
  { key:'iout', label:'Iout', title:'arus keluar', unit:'A', digits:3 },
];
export const emptyDistributionPlan = () => ({A:[],B:[],C:[]});
export function togglePlannedSource(plan, cluster, source) {
  if (!DESTINATIONS.includes(cluster) || !SOURCE_NODES.some(s => s.id === source)) throw new Error('Cluster atau sumber tidak dikenal.');
  const current = plan[cluster] || [];
  return {...plan, [cluster]:current.includes(source) ? current.filter(id => id !== source) : SOURCE_NODES.filter(s => current.includes(s.id) || s.id === source).map(s => s.id)};
}
export function distributionIsLive(state, elapsedMs = 0, error = '') {
  return state?.schemaVersion === 3 && !error && gridIsFresh(state.grid, elapsedMs);
}
export function readDistribution(state, elapsedMs = 0, error = '', metric = 'vout') {
  const parameter = GRID_METRICS.find(item => item.key === metric);
  if (!parameter) throw new Error('Parameter harus tegangan atau arus.');
  const live = distributionIsLive(state, elapsedMs, error);
  const valid = (n,max) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
  const nodes = SOURCE_NODES.map(node => {
    const matches = state?.grid?.snapshot?.sources?.filter(s => s.id === node.sourceId) || [];
    const source = matches.length === 1 ? matches[0] : null;
    const statusAvailable = Boolean(live && source && [0,1,2].includes(source.status));
    return {...node, statusAvailable, status:statusAvailable ? source.status : null,
      vin:statusAvailable && valid(source.vin,655.35) ? source.vin : null,
      vout:statusAvailable && valid(source.vout,655.35) ? source.vout : null,
      iout:statusAvailable && valid(source.iout,65.535) ? source.iout : null};
  });
  const maximum = metric === 'vout' ? 24 : Math.max(metric === 'vin' ? 24 : 1,...nodes.map(n => n[metric] ?? 0));
  for (const node of nodes) node.heatColor = measurementColor(node[metric],maximum,node.statusAvailable && node.status !== 0);
  return {live,nodes,metric,maximum,unit:parameter.unit,parameter};
}
export function captureDistribution(state, plan, elapsedMs, error, label, at = Date.now()) {
  const result = readDistribution(state, elapsedMs, error);
  if (!result.live || !result.nodes.every(n => n.statusAvailable && (n.vout !== null || n.iout !== null))) throw new Error('Catatan memerlukan pembacaan sumber yang masih aktif.');
  const { receivedAt, sequence, terminalTime, targetVoltage } = state.grid.snapshot;
  return {label:String(label || 'Pengukuran').slice(0,80),at,receivedAt,sequence,terminalTime,targetVoltage,
    plan:Object.fromEntries(DESTINATIONS.map(id => [id,[...(plan[id] || [])]])),
    sources:result.nodes.map(n => ({id:n.sourceId,key:n.key,name:n.name,vin:n.vin,vout:n.vout,iout:n.iout,status:n.status}))};
}
export function distributionCsv(records) {
  const cell = value => { let s = String(value ?? ''); if (/^\s*[=+\-@]/.test(s)) s = "'"+s; return '"'+s.replace(/"/g,'""')+'"'; };
  const rows = [['Pengukuran','Waktu_catat_ISO','Waktu_telemetri_ISO','Urutan_paket','Sumber','ID_sumber','Vout_sumber_V','Iout_sumber_A','Status_sumber','Rencana_cluster_belum_diterapkan','Vin_sumber_V','Target_global_V','Waktu_HMI']];
  for (const record of records) for (const source of record.sources) rows.push([record.label,new Date(record.at).toISOString(),new Date(record.receivedAt).toISOString(),record.sequence,source.name,source.id,source.vout,source.iout,source.status,
    DESTINATIONS.filter(id => record.plan[id].includes(source.key)).join(' | '),source.vin,record.targetVoltage,record.terminalTime]);
  return '\uFEFF'+rows.map(row => row.map(cell).join(',')).join('\r\n');
}
