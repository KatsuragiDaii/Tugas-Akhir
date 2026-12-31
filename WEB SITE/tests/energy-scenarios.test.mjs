import test from 'node:test';
import assert from 'node:assert/strict';
import {initialEnergyScenario,solveEnergyScenario,validateScenario} from '../src/lib/energy-scenarios.js';
const setup=()=>{const s=initialEnergyScenario();for(const v of Object.values(s.sources))v.watts=0;s.reserve=0;return s;};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('blank source assumptions do not silently become zero capacity',()=>{
  assert.equal(solveEnergyScenario(initialEnergyScenario()).valid,false);
  const s=setup();assert.equal(solveEnergyScenario(s).valid,true);
});
test('one source is shared across clusters and high priority receives power first',()=>{
  const s=setup();s.sources.plts.watts=100;for(const c of s.clusters)c.watts=70;
  const r=solveEnergyScenario(s);assert.deepEqual(r.clusters.map(c=>c.served),[70,30,0]);near(r.deficit,110);near(r.sources[0].used,100);
});
test('residual routing avoids a greedy dead end without reducing priority service',()=>{
  const s=setup();s.sources.plts.watts=50;s.sources.pltmh.watts=50;
  s.clusters[0]={id:'A',watts:50,priority:1,sources:['plts','pltmh']};s.clusters[1]={id:'B',watts:50,priority:2,sources:['plts']};
  const r=solveEnergyScenario(s);near(r.deficit,0);near(r.clusters[0].allocation.pltmh,50);near(r.clusters[1].allocation.plts,50);
});
test('source factors, reserve and duration affect energy with correct units',()=>{
  const s=setup();s.sources.plts={watts:200,factor:50};s.reserve=20;s.hours=2;s.clusters[0].watts=100;
  const r=solveEnergyScenario(s);near(r.supply,80);near(r.reserved,20);near(r.servedKwh,.16);near(r.deficitKwh,.04);
});
test('disconnected cluster cannot use spare capacity and scenario predicts routing deficit',()=>{
  const s=setup();s.sources.pltmh.watts=100;s.clusters[0].watts=50;s.clusters[0].sources=['plts'];
  const r=solveEnergyScenario(s);near(r.served,0);near(r.deficit,50);assert.ok(r.insights.some(v=>v.includes('tidak tersalurkan')));
});
test('priority order is independent of array order; ties follow A-B-C',()=>{
  const s=setup();s.sources.pltb.watts=50;s.clusters.reverse();for(const c of s.clusters){c.watts=40;c.priority=1;}
  const r=solveEnergyScenario(s);assert.deepEqual(r.clusters.map(c=>c.served),[40,10,0]);
  s.clusters.find(c=>c.id==='C').priority=1;for(const c of s.clusters.filter(c=>c.id!=='C'))c.priority=2;
  assert.deepEqual(solveEnergyScenario(s).clusters.map(c=>c.served),[10,0,40]);
});
test('empty routes and zero demand remain well-defined',()=>{
  const s=setup();s.clusters[0].watts=5;s.clusters[0].sources=[];const r=solveEnergyScenario(s);
  near(r.deficit,5);assert.ok(r.insights.some(v=>v.includes('belum memilih sumber')));
});
test('invalid bounds, duplicated routes and clusters are rejected',()=>{
  for(const [key,value] of [['hours',0],['hours',169],['voltage',0],['voltage',25],['reserve',51],['reserve',-1]]){
    const s=setup();s[key]=value;assert.equal(solveEnergyScenario(s).valid,false);
  }
  const s=setup();s.clusters[0].sources=['plts','plts'];assert.ok(validateScenario(s).length);
  s.clusters[0].sources=['plts'];s.clusters[0].watts=-1;assert.ok(validateScenario(s).length);
  s.clusters[0].watts=1;s.clusters[0].priority=1.5;assert.ok(validateScenario(s).length);
  s.clusters[0].priority=1;s.clusters[0].id='B';assert.ok(validateScenario(s).length);
});
test('deterministic varied scenarios conserve source and cluster power, never use forbidden routes',()=>{
  let seed=12345;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<150;i++){
    const s=setup();s.reserve=random()*50;s.hours=1+random()*100;
    for(const v of Object.values(s.sources)){v.watts=random()*500;v.factor=random()*100;}
    for(const c of s.clusters){c.watts=random()*200;c.priority=1+Math.floor(random()*3);c.sources=c.sources.filter(()=>random()>.4);}
    const before=JSON.stringify(s),r=solveEnergyScenario(s);assert.equal(r.valid,true);assert.equal(JSON.stringify(s),before);
    near(r.served+r.deficit,r.demand);near(r.servedKwh+r.deficitKwh,r.demandKwh);
    for(const source of r.sources){assert.ok(source.used<=source.usable+1e-6);near(source.used+source.unused,source.usable);}
    for(const c of r.clusters){near(Object.values(c.allocation).reduce((a,b)=>a+b,0),c.served);assert.ok(c.served<=c.demand+1e-6);for(const id of Object.keys(c.allocation))if(!s.clusters.find(v=>v.id===c.id).sources.includes(id))near(c.allocation[id],0);}
  }
});
