export const ANALYTIC_PLANTS = ['plts', 'pltmh', 'pltb'];
export const MAX_ANALYTIC_ROWS = 18000;
export const numeric = value => {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
export const analyticNumber = (value, digits = 2) => Number.isFinite(value)
  ? value.toLocaleString('id-ID', {maximumFractionDigits:digits}) : '—';

// Parse quoted comma/semicolon CSV without executing or uploading its content.
export function parseCurveCsv(text) {
  if (typeof text !== 'string' || text.length > 5 * 1024 * 1024) throw new Error('CSV maksimum 5 MB.');
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delimiter = first.includes(';') ? ';' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === delimiter || c === '\n' || c === undefined)) {
      row.push(cell.replace(/\r$/, '')); cell = '';
      if (c !== delimiter) {
        if (row.some(v => v.trim() !== '')) rows.push(row);
        row = [];
        if (rows.length > MAX_ANALYTIC_ROWS + 1) throw new Error('CSV maksimum 18.000 baris data.');
      }
    } else if (c !== undefined) cell += c;
  }
  if (quoted) throw new Error('Tanda kutip CSV belum ditutup.');
  if (rows.length < 2) throw new Error('CSV harus berisi header dan data tegangan/arus.');
  const labels = rows.shift();
  const headers = labels.map(s => s.trim().toLowerCase().replace(/\s*\([^)]*\)\s*/g, '').replace(/\s+/g, '_'));
  const column = aliases => {
    const indices = headers.flatMap((h, i) => aliases.includes(h) ? [i] : []);
    if (indices.length !== 1) throw new Error('Gunakan tepat satu kolom voltage (V) dan satu current (A).');
    return indices[0];
  };
  const v = column(['voltage','tegangan','v','vout']);
  const a = column(['current','arus','i','iout']);
  const divisor = /\(\s*ma\s*\)/i.test(labels[a]) ? 1000 : 1;
  const read = value => numeric(delimiter === ';' && typeof value === 'string' ? value.replace(',', '.') : value);
  return rows.map((cells, i) => ({voltage:read(cells[v]),current:read(cells[a])===null?null:read(cells[a])/divisor,row:i + 2}));
}

export function analyzeCurve(rows, options = {}) {
  const plant = ANALYTIC_PLANTS.includes(options.plant) ? options.plant : 'plts';
  const points = [], rejected = {missing:0,negative:0};
  for (const [index, row] of rows.entries()) {
    const voltage = numeric(row.voltage), current = numeric(row.current);
    if (voltage === null || current === null || !Number.isFinite(voltage * current)) { rejected.missing++; continue; }
    if (voltage < 0 || current < 0) { rejected.negative++; continue; }
    points.push({voltage,current,power:voltage * current,row:row.row ?? index + 1,time:row.time ?? null});
  }
  const ordered = [...points].sort((a,b) => a.voltage - b.voltage);
  const uniqueVoltages = new Set(points.map(p => p.voltage)).size;
  const peak = points.reduce((best,p) => !best || p.power > best.power ? p : best, null);
  const minVoltage = ordered[0]?.voltage ?? null, maxVoltage = ordered.at(-1)?.voltage ?? null;
  const qualifiedSweep = options.kind === 'sweep' && options.stable === true && points.length >= 5 && uniqueVoltages >= 5;
  const panelSweep = qualifiedSweep && plant === 'plts' && options.location === 'generator';
  const isc = panelSweep ? Math.max(0, ...points.filter(p => p.voltage === 0).map(p => p.current)) || null : null;
  const voc = panelSweep ? Math.max(0, ...points.filter(p => p.current === 0).map(p => p.voltage)) || null : null;
  const endpointsConsistent = Boolean(isc && voc && maxVoltage === voc && points.every(p => p.current <= isc) && peak?.power > 0 && peak.voltage < voc);
  const fillFactor = endpointsConsistent ? peak.power / (isc * voc) : null;
  const insights = [];
  if (!points.length) insights.push('Belum ada pasangan tegangan dan arus yang valid untuk dianalisis.');
  else insights.push(`Daya tertinggi teramati ${analyticNumber(peak.power)} W pada ${analyticNumber(peak.voltage)} V dan ${analyticNumber(peak.current)} A. Ini merupakan titik yang diukur, tanpa ekstrapolasi.`);
  if (points.length < 5 || uniqueVoltages < 5) insights.push('Cakupan data masih terbatas. Tambahkan pengukuran pada sedikitnya lima nilai tegangan yang berbeda.');
  if (!qualifiedSweep) insights.push('Data ditampilkan sebagai titik operasi. Log harian atau kondisi yang berubah belum membuktikan kurva karakteristik maupun MPP pembangkit.');
  if (qualifiedSweep && !panelSweep) insights.push(plant === 'plts'
    ? 'Titik ukur perlu dikonfirmasi pada keluaran panel sebelum menyimpulkan parameter sel surya. Keluaran konverter memiliki karakteristik berbeda.'
    : 'Kurva menunjukkan karakteristik keluaran pada kondisi uji beban tersebut. Pertahankan kecepatan angin/putaran untuk PLTB atau debit/head/jenis turbin untuk PLTMH; parameter panel surya tidak diterapkan.');
  if (panelSweep && !endpointsConsistent) insights.push('Puncak sapuan terukur tersedia, tetapi Voc, Isc, atau cakupan ujung kurva belum lengkap/konsisten. Fill factor dan klaim MPP penuh tidak dihitung.');
  if (fillFactor !== null) insights.push(`Sapuan mencakup titik V=0 dan I=0 yang konsisten. Fill factor terukur ${(fillFactor * 100).toFixed(1)}%; hasil hanya berlaku untuk kondisi sapuan yang dinyatakan pengguna.`);
  if (rejected.missing + rejected.negative) insights.push(`${rejected.missing + rejected.negative} baris dikeluarkan: ${rejected.missing} pasangan hilang/tidak valid, ${rejected.negative} nilai negatif. Nol tetap merupakan pengukuran yang sah.`);
  if (points.length >= 5 && maxVoltage > 0 && (maxVoltage - minVoltage) / maxVoltage < 0.05) insights.push('Rentang tegangan kurang dari 5% nilai tertinggi. Titik terlalu berdekatan untuk menggambarkan seluruh karakteristik pembangkit.');
  if (qualifiedSweep && plant === 'plts') {
    let rises = 0;
    for (let i = 1; i < ordered.length; i++) if (ordered[i].voltage > ordered[i-1].voltage && ordered[i].current > ordered[i-1].current * 1.05 + 0.001) rises++;
    if (rises) insights.push('Arus meningkat pada sebagian langkah tegangan. Tinjau kestabilan cahaya/suhu, urutan sapuan, dan sensor; pola ini bukan diagnosis kerusakan.');
  }
  return {plant,points:ordered,count:points.length,total:rows.length,rejected,uniqueVoltages,peak,minVoltage,maxVoltage,
    qualifiedSweep,panelSweep,isc,voc,fillFactor,completePanelSweep:endpointsConsistent,insights};
}

// Limit drawing work, while retaining both voltage endpoints and the actual peak.
export function curvePlotPoints(analysis, limit = 400) {
  const rows = analysis.points;
  if (rows.length <= limit) return rows;
  const indices = new Set([0, rows.length - 1, rows.indexOf(analysis.peak)]);
  for (let i = 0; i < limit - 3; i++) indices.add(Math.round(i * (rows.length - 1) / (limit - 4)));
  return [...indices].filter(i => i >= 0).sort((a,b) => a-b).map(i => rows[i]);
}

export function exportCurveCsv(analysis, provenance, options) {
  const cell = value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const rows = [['Pembangkit','Sumber_data','Jenis_data','Kondisi_stabil_dinyatakan','Titik_ukur','Baris_asal','Voltage (V)','Current (A)','Power (W)'],
    ...analysis.points.map(p => [analysis.plant,provenance,options.kind,options.stable ? 'ya' : 'tidak',options.location,p.row,p.voltage,p.current,p.power])];
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}

export function saveAnalyticFile(text, filename, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
