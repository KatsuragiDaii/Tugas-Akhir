import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeCurve,parseCurveCsv,exportCurveCsv,curvePlotPoints,MAX_ANALYTIC_ROWS} from '../src/lib/energy-analytics.js';
const panel=[{voltage:0,current:5},{voltage:5,current:4.9},{voltage:10,current:4.8},{voltage:15,current:4.5},{voltage:18,current:4},{voltage:20,current:0}];
const sweep={plant:'plts',kind:'sweep',stable:true,location:'generator'};

test('ordinary telemetry never implies Voc, Isc, or a complete PV curve',()=>{
  const a=analyzeCurve(panel,{plant:'plts'});
  assert.equal(a.peak.power,72);assert.equal(a.peak.voltage,18);assert.equal(a.qualifiedSweep,false);
  assert.equal(a.voc,null);assert.equal(a.isc,null);assert.equal(a.fillFactor,null);
});
test('controlled panel sweep computes measured endpoints and fill factor without extrapolating',()=>{
  const a=analyzeCurve(panel,sweep);
  assert.equal(a.completePanelSweep,true);assert.equal(a.voc,20);assert.equal(a.isc,5);assert.equal(a.fillFactor,.72);
  assert.deepEqual(a.points.map(p=>p.power),[0,24.5,48,67.5,72,0]);
});
test('stable conditions and generator measurement must be explicitly declared',()=>{
  for(const options of [{...sweep,stable:false},{...sweep,location:'converter'},{...sweep,location:'unknown'},{...sweep,plant:'pltb'},{...sweep,plant:'pltmh'}]){
    const a=analyzeCurve(panel,options);assert.equal(a.fillFactor,null);assert.equal(a.isc,null);assert.equal(a.voc,null);
  }
});
test('incomplete endpoints do not fabricate fill factor or maximum-power claims',()=>{
  const a=analyzeCurve(panel.slice(0,-1),sweep);assert.equal(a.voc,null);assert.equal(a.fillFactor,null);assert.equal(a.completePanelSweep,false);
  const b=analyzeCurve([...panel,{voltage:12,current:8}],sweep);assert.equal(b.fillFactor,null);assert.equal(b.completePanelSweep,false);
});
test('missing, negative and overflowing pairs are rejected while zeros remain valid',()=>{
  const a=analyzeCurve([{voltage:null,current:1},{voltage:'',current:1},{voltage:-1,current:2},{voltage:3,current:-1},{voltage:1e308,current:1e308},{voltage:0,current:0},{voltage:'10',current:'2'}]);
  assert.equal(a.count,2);assert.deepEqual(a.rejected,{missing:3,negative:2});assert.equal(a.peak.power,20);
});
test('CSV supports original device-log headers, quoted fields, BOM and decimal semicolon values',()=>{
  assert.deepEqual(parseCurveCsv('\uFEFF"No","Voltage (V)","Current (A)","memo"\r\n1,12.5,2,"a,b"'),[{voltage:12.5,current:2,row:2}]);
  assert.deepEqual(parseCurveCsv('voltage;current\n12,5;2,25\n'),[{voltage:12.5,current:2.25,row:2}]);
  const rows=parseCurveCsv('v,i,note\n0,0,"line\none"\n4,,x');assert.equal(rows[0].voltage,0);assert.equal(rows[1].current,null);
});
test('CSV rejects missing/ambiguous headers, unclosed quotes and excessive rows',()=>{
  for(const text of ['v,power\n1,2','v,voltage,current\n1,1,2','voltage,current\n"1,2','voltage,current'])assert.throws(()=>parseCurveCsv(text));
  assert.throws(()=>parseCurveCsv('voltage,current\n'+'1,2\n'.repeat(MAX_ANALYTIC_ROWS+1)));
});
test('plot sampling preserves both endpoints and the actual peak; export retains all valid data',()=>{
  const rows=Array.from({length:2000},(_,i)=>({voltage:i,current:i===999?10000:1}));
  const a=analyzeCurve(rows);const plotted=curvePlotPoints(a);
  assert.ok(plotted.length<=400);assert.ok(plotted.includes(a.peak));assert.equal(plotted[0].voltage,0);assert.equal(plotted.at(-1).voltage,1999);
  const csv=exportCurveCsv(a,'=DANGEROUS()',{});assert.ok(csv.includes("'=DANGEROUS()"));assert.equal(parseCurveCsv(csv).length,2000);
});
test('insufficient voltage coverage is reported even with many rows',()=>{
  const a=analyzeCurve(Array.from({length:100},()=>({voltage:24,current:1})),sweep);
  assert.equal(a.qualifiedSweep,false);assert.ok(a.insights.some(s=>s.includes('Rentang tegangan')));
});
