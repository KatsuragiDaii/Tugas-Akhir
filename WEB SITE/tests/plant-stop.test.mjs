import { test } from "node:test";
import assert from "node:assert/strict";
import { stopPlant } from "../src/lib/plant-stop.js";

const step = { name: "pompa", down: true, integer: true, max: 10, tag: "DOWN", get: s => s.speed };
const valve = { name: "katup", max: 1, tag: "VALVE", get: s => s.open };
function setup(initial, updates) {
  let sample = initial, time = 0;
  const sent = [];
  return {
    controls: [step, valve], sent, read: () => sample, fresh: () => true, progress() {},
    now: () => time, wait: async () => { time += 1000; sample = updates.shift() ?? sample; },
    send: async (tag, value) => { sent.push([tag, value]); return {state:true}; },
  };
}

test("pump reaches zero before closing valve, unchanged readings do not cause repeats", async () => {
  const s = setup({speed:2,open:true}, [{speed:2,open:true},{speed:1,open:true},{speed:0,open:true},{speed:0,open:false}]);
  await stopPlant(s);
  assert.deepEqual(s.sent, [["DOWN","1"],["DOWN","1"],["VALVE","0"]]);
});
test("invalid readings never count as zero", async () => {
  for (const speed of [null, "", -1, 1.5, 11, undefined]) {
    const s = setup({speed,open:true}, []);
    await assert.rejects(stopPlant(s), /tidak valid/);
    assert.deepEqual(s.sent, []);
  }
});
test("zero already confirmed requires no write", async () => {
  const s = setup({speed:"0",open:false}, []);
  await stopPlant(s);
  assert.deepEqual(s.sent, []);
});
test("missing feedback, stale source and unexpected increase halt the sequence", async () => {
  for (const updates of [[], [{speed:4}]]) {
    const s = setup({speed:3}, updates);
    await assert.rejects(stopPlant(s));
    assert.equal(s.sent.length, 1);
  }
  const s = setup({speed:2}, []);
  s.fresh = () => !s.sent.length;
  await assert.rejects(stopPlant(s), /terputus/);
  assert.equal(s.sent.length, 1);
});
test("rejection never advances to next control", async () => {
  const s = setup({speed:1,open:true}, []);
  s.send = async () => ({error:true});
  await assert.rejects(stopPlant(s), /pengiriman/i);
});
test("dimmer receives absolute zero once even if feedback is gradual", async () => {
  const s = setup({speed:70}, [{speed:40},{speed:0}]);
  s.controls = [{...step,tag:"light",max:100,down:false}];
  await stopPlant(s);
  assert.deepEqual(s.sent, [["light","0"]]);
});
