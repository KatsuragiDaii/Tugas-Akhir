import { ANALYTIC_PLANTS, numeric } from './energy-analytics.js';
export const CLUSTERS = ['A','B','C'];
export function initialEnergyScenario() {
  return {name:'Skenario 1',hours:1,voltage:24,reserve:10,
    sources:Object.fromEntries(ANALYTIC_PLANTS.map(id => [id,{watts:'',factor:100,origin:'manual'}])),
    clusters:CLUSTERS.map((id,index) => ({id,watts:0,priority:index + 1,sources:[...ANALYTIC_PLANTS]}))};
}

export function validateScenario(input) {
  const errors = [];
  const valid = (v,min,max) => numeric(v) !== null && numeric(v) >= min && numeric(v) <= max;
  if (!valid(input.hours,1/60,168)) errors.push('Durasi harus 1 menit–168 jam.');
  if (!valid(input.voltage,5,24)) errors.push('Tegangan rencana harus 5–24 V.');
  if (!valid(input.reserve,0,50)) errors.push('Cadangan harus 0–50%.');
  for (const id of ANALYTIC_PLANTS) {
    if (!valid(input.sources?.[id]?.watts,0,100000)) errors.push(`Isi acuan daya ${id.toUpperCase()} dalam 0–100.000 W; gunakan 0 jika tidak tersedia.`);
    if (!valid(input.sources?.[id]?.factor,0,100)) errors.push(`Faktor ${id.toUpperCase()} harus 0–100%.`);
  }
  if (!Array.isArray(input.clusters) || input.clusters.length !== 3 || new Set(input.clusters.map(c => c.id)).size !== 3) errors.push('Skenario harus memuat Cluster A, B, dan C sekali masing-masing.');
  else for (const c of input.clusters) {
    if (!CLUSTERS.includes(c.id) || !valid(c.watts,0,100000) || ![1,2,3].includes(numeric(c.priority))) errors.push(`Kebutuhan/prioritas Cluster ${c.id} tidak valid.`);
    if (!Array.isArray(c.sources) || new Set(c.sources).size !== c.sources.length || c.sources.some(s => !ANALYTIC_PLANTS.includes(s))) errors.push(`Sumber Cluster ${c.id} tidak valid.`);
  }
  return errors;
}

export function solveEnergyScenario(input) {
  const errors = validateScenario(input);
  if (errors.length) return {valid:false,errors};
  const hours = Number(input.hours), reserve = Number(input.reserve) / 100;
  const sources = ANALYTIC_PLANTS.map(id => ({id,reference:Number(input.sources[id].watts),factor:Number(input.sources[id].factor),
    available:Number(input.sources[id].watts) * Number(input.sources[id].factor) / 100}));
  for (const s of sources) {s.reserved = s.available * reserve; s.usable = s.available - s.reserved;}
  // Priority max-flow. Existing cluster sink edges cannot lose flow; residual
  // source/cluster edges can reroute earlier supply to avoid greedy dead ends.
  const graph = Array.from({length:8}, () => []), sourceNode=0, sink=7;
  const add = (from,to,capacity) => {
    const forward={to,capacity,initial:capacity,reverse:graph[to].length};
    const back={to:from,capacity:0,initial:0,reverse:graph[from].length};
    graph[from].push(forward); graph[to].push(back); return forward;
  };
  sources.forEach((s,i) => add(sourceNode,i+1,s.usable));
  const edges = {};
  for (const c of input.clusters) for (const [i,s] of sources.entries()) {
    if (c.sources.includes(s.id)) edges[c.id+s.id]=add(i+1,CLUSTERS.indexOf(c.id)+4,300000);
  }
  const augment = () => {
    while (true) {
      const parent=Array(8).fill(null), queue=[sourceNode]; parent[sourceNode]=[-1,-1];
      for (let q=0;q<queue.length && !parent[sink];q++) {
        const u=queue[q];
        graph[u].forEach((e,i) => {if(e.capacity>1e-9 && !parent[e.to]) {parent[e.to]=[u,i];queue.push(e.to);}});
      }
      if (!parent[sink]) return;
      let amount=Infinity;
      for(let v=sink;v!==sourceNode;v=parent[v][0]) {const [u,i]=parent[v];amount=Math.min(amount,graph[u][i].capacity);}
      for(let v=sink;v!==sourceNode;v=parent[v][0]) {const [u,i]=parent[v],e=graph[u][i];e.capacity-=amount;graph[v][e.reverse].capacity+=amount;}
    }
  };
  const sinkEdges={};
  const prioritized=[...input.clusters].sort((a,b)=>Number(a.priority)-Number(b.priority)||a.id.localeCompare(b.id));
  for (const c of prioritized) {sinkEdges[c.id]=add(CLUSTERS.indexOf(c.id)+4,sink,Number(c.watts));augment();}
  const clusters=CLUSTERS.map(id=>{
    const c=input.clusters.find(c=>c.id===id), e=sinkEdges[id], served=Math.max(0,e.initial-e.capacity);
    return {id,priority:Number(c.priority),demand:Number(c.watts),served,deficit:Math.max(0,Number(c.watts)-served),
      energyKwh:served*hours/1000,allocation:Object.fromEntries(sources.map(s=>{const edge=edges[id+s.id];return [s.id,edge ? Math.max(0,edge.initial-edge.capacity) : 0];}))};
  });
  for(const s of sources) {s.used=clusters.reduce((sum,c)=>sum+c.allocation[s.id],0);s.unused=Math.max(0,s.usable-s.used);}
  const demand=clusters.reduce((n,c)=>n+c.demand,0), served=clusters.reduce((n,c)=>n+c.served,0),deficit=Math.max(0,demand-served);
  const insights=[];
  if (!demand) insights.push('Isi kebutuhan daya cluster untuk mendapatkan rencana penyaluran.');
  else if (deficit > 1e-6) insights.push(`Defisit rencana ${deficit.toFixed(2)} W. Kurangi kebutuhan cluster berprioritas lebih rendah atau tinjau acuan daya dan pilihan sumber.`);
  else insights.push('Kebutuhan seluruh cluster terpenuhi dalam asumsi daya konstan dan pilihan sumber pada skenario ini.');
  if (deficit > 1e-6 && sources.some(s=>s.unused>1e-6)) insights.push('Masih ada daya sumber yang tidak tersalurkan. Tinjau pilihan sumber tiap cluster; menambah kapasitas saja belum tentu mengatasi pembatasan rute.');
  const noRoute=input.clusters.filter(c=>Number(c.watts)>0 && !c.sources.length);
  if(noRoute.length) insights.push(`Cluster ${noRoute.map(c=>c.id).join(', ')} belum memilih sumber.`);
  insights.push('Prioritas 1 dilayani terlebih dahulu; prioritas sama memakai urutan A–B–C. Alokasi boleh parsial. Satu kapasitas sumber dibagi bersama, tidak dihitung ulang untuk setiap cluster.');
  insights.push('Energi dihitung dari daya konstan × durasi. Faktor ketersediaan dan cadangan adalah asumsi pengguna, bukan ramalan cuaca atau kapasitas maksimum hasil pengukuran.');
  return {valid:true,errors:[],name:String(input.name||'Skenario').slice(0,80),hours,voltage:Number(input.voltage),sources,clusters,demand,served,deficit,
    supply:sources.reduce((n,s)=>n+s.usable,0),reserved:sources.reduce((n,s)=>n+s.reserved,0),
    demandKwh:demand*hours/1000,servedKwh:served*hours/1000,deficitKwh:deficit*hours/1000,insights};
}
