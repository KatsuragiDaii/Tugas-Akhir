import test from "node:test";
import assert from "node:assert/strict";
import { PUMP_MAX_LEVEL, pumpLevel, nextPumpLevel } from "../src/lib/pltmh-pump.js";

test("SPEED 0 through 10 are integer levels, including numeric strings", () => {
  for (let level = 0; level <= 10; level++) {
    assert.equal(pumpLevel(level), level);
    assert.equal(pumpLevel(String(level)), level);
  }
  assert.equal(pumpLevel("10"), PUMP_MAX_LEVEL, "maximum is level 10, never 0.05 Hz");
});

test("each plus/minus click changes exactly one level and stops at the boundaries", () => {
  let level = 0;
  for (let click = 1; click <= 12; click++) {
    level = nextPumpLevel(level, 1);
    assert.equal(level, Math.min(10, click));
  }
  for (let click = 1; click <= 12; click++) {
    level = nextPumpLevel(level, -1);
    assert.equal(level, Math.max(0, 10 - click));
  }
});

test("missing, invalid, and frequency-scaled values cannot enable a pump command", () => {
  for (const value of [undefined, null, true, false, "", " ", "Hz", NaN, Infinity, -1, 11, 0.05, 10000, {}, []]) {
    assert.equal(pumpLevel(value), null);
    assert.equal(nextPumpLevel(value, 1), null);
    assert.equal(nextPumpLevel(value, -1), null);
  }
  for (const direction of [0, 2, -2, "1", NaN]) assert.equal(nextPumpLevel(5, direction), null);
});
