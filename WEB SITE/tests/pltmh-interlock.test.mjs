import test from "node:test";
import assert from "node:assert/strict";
import { TURBINE_KEYS, NO_TURBINE_ON, activeTurbineKeys, canToggleTurbine, toggleSimulationTurbine, turbineFlag, turbineRequestConfirmed, turbineCommandValue } from "../src/lib/pltmh-interlock.js";

test("each turbine locks the other three until switched off", () => {
  for (const key of TURBINE_KEYS) {
    let state = toggleSimulationTurbine(NO_TURBINE_ON, key);
    assert.deepEqual(activeTurbineKeys(state), [key]);
    assert.equal(canToggleTurbine(state, key), true, "active switch remains usable to turn off");
    for (const other of TURBINE_KEYS.filter((candidate) => candidate !== key)) {
      assert.equal(canToggleTurbine(state, other), false);
      assert.equal(toggleSimulationTurbine(state, other), state, "handler refuses activation, not just the UI");
    }
    state = toggleSimulationTurbine(state, key);
    assert.deepEqual(state, NO_TURBINE_ON);
    for (const other of TURBINE_KEYS) assert.equal(canToggleTurbine(state, other), true);
  }
});

test("all 12 transitions between different turbines require an off step", () => {
  for (const from of TURBINE_KEYS) for (const to of TURBINE_KEYS) {
    if (from === to) continue;
    const state = toggleSimulationTurbine(NO_TURBINE_ON, from);
    assert.deepEqual(activeTurbineKeys(toggleSimulationTurbine(state, to)), [from]);
    const off = toggleSimulationTurbine(state, from);
    assert.deepEqual(activeTurbineKeys(toggleSimulationTurbine(off, to)), [to]);
  }
});

test("a pending online command blocks every toggle including duplicate clicks", () => {
  for (const key of TURBINE_KEYS) {
    assert.equal(canToggleTurbine(NO_TURBINE_ON, key, { pending: true }), false);
    assert.equal(canToggleTurbine({ ...NO_TURBINE_ON, [key]: true }, key, { pending: true }), false);
  }
});

test("reported state, not an HTTP response, confirms an activation or deactivation", () => {
  for (const expected of [true, false]) {
    const request = { key: "pelton", expected };
    const opposite = { turbinesKnown: true, turbines: { ...NO_TURBINE_ON, pelton: !expected } };
    const matching = { turbinesKnown: true, turbines: { ...NO_TURBINE_ON, pelton: expected } };
    assert.equal(turbineRequestConfirmed(request, opposite), false);
    assert.equal(turbineRequestConfirmed(request, matching), true);
    assert.equal(turbineRequestConfirmed(request, { ...matching, turbinesKnown: false }), false);
  }
  assert.equal(turbineRequestConfirmed(null, { turbinesKnown: true, turbines: NO_TURBINE_ON }), false);
});

test("unknown telemetry does not unlock controls and numeric string zero is off", () => {
  for (const value of [undefined, null, "", "  ", "false", "bad", NaN, Infinity, -1, {}, []]) assert.equal(turbineFlag(value), null);
  for (const value of [0, "0", false]) assert.equal(turbineFlag(value), false);
  for (const value of [1, "1", true, 2]) assert.equal(turbineFlag(value), true);
  for (const key of TURBINE_KEYS) assert.equal(canToggleTurbine(NO_TURBINE_ON, key, { known: false }), false);
  assert.equal(canToggleTurbine(NO_TURBINE_ON, "invalid"), false);
});

test("conflicting live reports allow only turning off already active valves", () => {
  const state = { ...NO_TURBINE_ON, pelton: true, crossFlow: true };
  assert.equal(canToggleTurbine(state, "pelton"), true);
  assert.equal(canToggleTurbine(state, "crossFlow"), true);
  assert.equal(canToggleTurbine(state, "kaplan"), false);
  assert.equal(canToggleTurbine(state, "francis"), false);
  const recovered = toggleSimulationTurbine(state, "crossFlow");
  assert.deepEqual(activeTurbineKeys(recovered), ["pelton"]);
  assert.equal(canToggleTurbine(recovered, "kaplan"), false);
});

test("OFF sends zero for every turbine; ON sends one", () => {
  for (const key of TURBINE_KEYS) {
    let state = NO_TURBINE_ON;
    const values = [];
    for (let click = 0; click < 4; click++) {
      const expected = !state[key];
      values.push(turbineCommandValue(expected));
      state = toggleSimulationTurbine(state, key);
    }
    assert.deepEqual(values, ["1", "0", "1", "0"]);
    assert.deepEqual(state, NO_TURBINE_ON);
  }
});

test("a known active turbine can be stopped even when another status is absent", () => {
  const state = { pelton: true, crossFlow: null, kaplan: false, francis: false };
  assert.equal(canToggleTurbine(state, "pelton", { known: false }), true);
  for (const key of ["crossFlow", "kaplan", "francis"]) assert.equal(canToggleTurbine(state, key, { known: false }), false);
});

test("OFF recovery requires a fresh sample, not the previously displayed OFF", () => {
  const oldSample = {};
  const request = { key: "pelton", expected: false, sample: oldSample };
  const device = { sample: oldSample, turbineStates: NO_TURBINE_ON };
  assert.equal(turbineRequestConfirmed(request, device), false);
  assert.equal(turbineRequestConfirmed(request, { ...device, sample: {} }), true);
  assert.equal(turbineRequestConfirmed(request, { sample: {}, turbineStates: { ...NO_TURBINE_ON, pelton: null } }), false);
});

test("missing unrelated status does not prevent acknowledging a confirmed stop", () => {
  const device = { turbinesKnown: false, turbineStates: { pelton: false, crossFlow: null, kaplan: false, francis: false } };
  assert.equal(turbineRequestConfirmed({ key: "pelton", expected: false }, device), true);
  for (const key of TURBINE_KEYS) assert.equal(canToggleTurbine(device.turbineStates, key, { known: false }), false);
});
