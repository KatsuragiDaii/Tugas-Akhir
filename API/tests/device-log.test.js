const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const { normalizePacket, parseLogQuery, dateInWib } = require("../services/log/device-log-data");
const { createDeviceLogRecorder } = require("../services/log/device-log-recorder");
const { createDeviceLogStore, CREATE_TABLE_SQL } = require("../models/device-log.model");
const { createDeviceLogController } = require("../controller/device-log.controller");

test("original sensor packets preserve zero, missing values, decimal precision, and PLTB voltage scaling", () => {
    const solar = normalizePacket("monitoring32122", { pv_volt: "18.345", pv_current: "0", pv_temperature: "", pv_humidity: "42.1", pv_lux: 0 });
    assert.deepEqual(solar.readings, { voltage: 18.345, current: 0, power: 0, temperature: null, humidity: 42.1, light: 0 });
    const wind = normalizePacket("pltb", { VOLTAGE: "1234", CURRENT: "1.25", WIND_SPEED: 5.5, TURBIN_ROTATION: 0, PLC_FAN_STEP: 4 });
    assert.deepEqual(wind.readings, { voltage: 12.34, current: 1.25, power: 15.425, windSpeed: 5.5, rpm: 0, fanStep: 4 });
    const hydro = normalizePacket("pltmh", { VOLTAGE: 12, CURRENT: -1.5, PRESSURE: "bad", PLTMH_FLOW: false, PLTMH_RPM: 320 });
    assert.deepEqual(hydro.readings, { voltage: 12, current: -1.5, power: -18, pressure: null, flow: null, rpm: 320 });
});

test("unknown, malformed, and command-only packets never generate sensor rows", () => {
    for (const group of ["unknown", "constructor", "__proto__", "ongrid"]) assert.equal(normalizePacket(group, { VOLTAGE: 10 }), null);
    for (const packet of [null, [], {}, { PLC_FAN_STEP: 5 }, { VOLTAGE: Infinity }, { VOLTAGE: " " }]) assert.equal(normalizePacket("pltb", packet), null);
    assert.equal(normalizePacket("monitoring32122", { pv_heater: 1 }), null);
    assert.equal(normalizePacket("pltb", { VOLTAGE: 0 }).readings.voltage, 0);
});

function recorderFixture(options = {}) {
    let now = 0;
    const batches = [], errors = [];
    const recorder = createDeviceLogRecorder({ clock: () => now, writeBatch: async (batch) => batches.push(structuredClone(batch)), onError: (error) => errors.push(error), ...options });
    return { recorder, batches, errors, at: (time) => { now = time; } };
}

test("bursts produce one latest snapshot per five-second boundary, independently for all three plants", async () => {
    const f = recorderFixture();
    f.at(100); f.recorder.observe("pltb", { VOLTAGE: 1000 });
    f.at(1100); f.recorder.observe("pltb", { VOLTAGE: 1100 });
    f.at(4800); f.recorder.observe("pltb", { VOLTAGE: 1200 });
    f.recorder.observe("monitoring32122", { pv_volt: 18 });
    f.recorder.observe("pltmh", { VOLTAGE: 24 });
    f.at(5000); await f.recorder.flush();
    assert.equal(f.batches.length, 1);
    assert.equal(f.batches[0].length, 3);
    assert.ok(f.batches[0].every((row) => row.recordedAt === 5000 && row.receivedAt === 4800));
    assert.equal(f.batches[0].find((row) => row.plant === "pltb").readings.voltage, 12);
    f.at(5100); f.recorder.observe("pltb", { VOLTAGE: 1250 });
    await f.recorder.flush();
    assert.equal(f.batches.length, 1, "repeated ticks in one slot must not write another row");
    f.at(10000); await f.recorder.flush();
    assert.equal(f.batches[1].length, 1);
    assert.equal(f.batches[1][0].readings.voltage, 12.5);
});

test("silence and timer stalls create gaps, never cloned or zero-filled measurements", async () => {
    const f = recorderFixture();
    f.at(1000); f.recorder.observe("pltmh", { VOLTAGE: 12 });
    f.at(5000); await f.recorder.flush();
    f.at(10000); await f.recorder.flush();
    f.at(15000); await f.recorder.flush();
    assert.equal(f.batches.length, 1);
    f.at(16000); f.recorder.observe("pltmh", { VOLTAGE: 13 });
    f.at(30000); await f.recorder.flush(); // event loop was paused; sample is stale
    assert.equal(f.batches.length, 1);
    f.at(32000); f.recorder.observe("pltmh", { VOLTAGE: 14 });
    f.at(35000); await f.recorder.flush();
    assert.deepEqual(f.batches.flat().map((row) => row.recordedAt), [5000, 35000]);
});

test("unchanged measurements arriving in new packets still produce new valid log rows", async () => {
    const f = recorderFixture();
    for (const boundary of [5000, 10000, 15000]) {
        f.at(boundary - 10); f.recorder.observe("pltb", { VOLTAGE: 0 });
        f.at(boundary); await f.recorder.flush();
    }
    assert.equal(f.batches.flat().length, 3);
    assert.ok(f.batches.flat().every((row) => row.readings.voltage === 0));
});

test("late timer callbacks never backdate packets received after the sampling boundary", async () => {
    const f = recorderFixture();
    f.at(5020); f.recorder.observe("pltb", { VOLTAGE: 1000 });
    f.at(5050); await f.recorder.flush();
    assert.equal(f.batches.length, 0);
    f.at(10000); await f.recorder.flush();
    assert.equal(f.batches[0][0].recordedAt, 10000);
    assert.equal(f.batches[0][0].receivedAt, 5020);
});

test("a failed write retries the original snapshots while preserving later samples", async () => {
    const calls = []; let fail = true;
    const f = recorderFixture({ writeBatch: async (batch) => { calls.push(structuredClone(batch)); if (fail) throw new Error("offline"); } });
    f.at(4900); f.recorder.observe("pltb", { VOLTAGE: 1000 });
    f.at(5000); await f.recorder.flush();
    assert.equal(f.recorder.status("pltb").storageDelayed, true);
    f.at(9900); f.recorder.observe("pltb", { VOLTAGE: 2000 });
    f.at(10000); fail = false; await f.recorder.flush();
    assert.deepEqual(calls[1].map((row) => [row.recordedAt, row.readings.voltage]), [[5000, 10], [10000, 20]]);
    assert.equal(f.recorder.status("pltb").pendingSamples, 0);
    assert.equal(f.recorder.status("pltb").storageDelayed, false);
});

test("slow SQL writes never overlap and cannot erase a later queued sample", async () => {
    let acknowledge; const calls = [];
    const f = recorderFixture({ writeBatch: (batch) => { calls.push(structuredClone(batch)); return new Promise((resolve) => { acknowledge = resolve; }); } });
    f.at(4900); f.recorder.observe("pltb", { VOLTAGE: 1000 });
    f.at(5000); const first = f.recorder.flush(); await Promise.resolve();
    f.at(9900); f.recorder.observe("pltb", { VOLTAGE: 2000 });
    f.at(10000); const second = f.recorder.flush();
    assert.equal(calls.length, 1);
    acknowledge(); await first; await second;
    assert.equal(f.recorder.status("pltb").pendingSamples, 1);
    const final = f.recorder.flush(); await Promise.resolve();
    assert.equal(calls[1][0].recordedAt, 10000);
    acknowledge(); await final;
    assert.equal(f.recorder.status("pltb").pendingSamples, 0);
});

test("bounded outage buffers report lost samples instead of silently growing forever", async () => {
    const f = recorderFixture({ maxPending: 2, writeBatch: async () => { throw new Error("offline"); } });
    for (const time of [5000, 10000, 15000]) {
        f.at(time - 1); f.recorder.observe("pltb", { VOLTAGE: time });
        f.at(time); await f.recorder.flush();
    }
    assert.equal(f.recorder.status("pltb").pendingSamples, 2);
    assert.equal(f.recorder.status("pltb").droppedSamples, 1);
    assert.ok(f.errors.length > 0);
});

test("recorder starts once, aligns to five-second boundaries and stops its timer", async () => {
    let now = 1234, id = 0; const scheduled = new Map();
    const recorder = createDeviceLogRecorder({ clock: () => now, writeBatch: async () => {}, setTimer: (callback, delay) => { scheduled.set(++id, { callback, delay }); return id; }, clearTimer: (key) => scheduled.delete(key) });
    recorder.start(); recorder.start();
    assert.equal(scheduled.size, 1);
    assert.equal(scheduled.get(1).delay, 3766);
    now = 5020; const first = scheduled.get(1); scheduled.delete(1); first.callback();
    assert.equal(scheduled.get(2).delay, 4980);
    recorder.stop(); assert.equal(scheduled.size, 0);
});

test("a backward server clock does not reuse an already recorded slot", async () => {
    const f = recorderFixture();
    f.at(4900); f.recorder.observe("pltb", { VOLTAGE: 1000 });
    f.at(5000); await f.recorder.flush();
    f.at(4000); f.recorder.observe("pltb", { VOLTAGE: 2000 }); await f.recorder.flush();
    f.at(5000); await f.recorder.flush();
    assert.equal(f.batches.length, 1);
});

test("date filters use WIB midnight and reject invalid dates, SQL strings, and oversized pages", () => {
    const query = parseLogQuery({ plant: "plts", date: "2026-11-22", limit: "20" });
    assert.equal(new Date(query.from).toISOString(), "2026-11-21T17:00:00.000Z");
    assert.equal(query.to - query.from, 86400000);
    assert.equal(dateInWib(Date.parse("2026-11-21T17:00:00Z")), "2026-11-22");
    for (const invalid of [{ plant: "plts;DROP TABLE x" }, { plant: ["plts"] }, { plant: "plts", date: "2026-02-30" }, { plant: "plts", date: "2026-11-22' OR 1=1" }, { plant: "plts", limit: "201" }, { plant: "plts", before: "NaN" }, { plant: "plts", limit: "-1" }]) assert.throws(() => parseLogQuery(invalid));
});

test("SQL storage initializes once, uses bound values, and writes idempotent keys", async () => {
    const calls = [];
    const sql = { query: (statement, values, callback) => { calls.push({ statement, values }); callback(null, []); } };
    const store = createDeviceLogStore(sql);
    const row = { plant: "plts", recordedAt: 5000, receivedAt: 4900, terminalTime: "untrusted ' value", readings: { voltage: 0, current: null } };
    await Promise.all([store.ensureTable(), store.ensureTable()]);
    await store.writeBatch([row]); await store.writeBatch([row]);
    assert.equal(calls.filter((call) => call.statement.sql.startsWith("CREATE")).length, 1);
    assert.match(CREATE_TABLE_SQL, /PRIMARY KEY \(plant, recorded_at_ms\)/);
    assert.match(calls[1].statement.sql, /ON DUPLICATE KEY UPDATE/);
    assert.ok(!calls[1].statement.sql.includes(row.terminalTime));
    assert.equal(calls[1].values[0][0][3], row.terminalTime);
    assert.deepEqual(JSON.parse(calls[1].values[0][0][4]), row.readings);
    assert.equal(calls[1].statement.timeout, 10000);
});

test("query pages are ordered newest first with an exclusive stable cursor", async () => {
    let selected;
    const sql = { query: (statement, values, callback) => {
        if (statement.sql.startsWith("CREATE")) return callback(null, []);
        selected = { statement, values };
        callback(null, [15000, 10000, 5000].map((time) => ({ recorded_at_ms: String(time), received_at_ms: String(time - 100), readings_json: '{"voltage":12}', terminal_time: null })));
    } };
    const store = createDeviceLogStore(sql);
    const page = await store.findPage({ plant: "pltmh", from: 0, to: 86400000, before: 20000, limit: 2 });
    assert.deepEqual(selected.values, ["pltmh", 0, 86400000, 20000, 3]);
    assert.match(selected.statement.sql, /recorded_at_ms < \?.*ORDER BY/s);
    assert.deepEqual(page.rows.map((row) => row.recordedAt), [15000, 10000]);
    assert.equal(page.nextBefore, 10000); assert.equal(page.hasMore, true);
});

test("failed table initialization can be retried after the database recovers", async () => {
    let calls = 0;
    const store = createDeviceLogStore({ query: (_, __, callback) => callback(++calls === 1 ? new Error("offline") : null, []) });
    await assert.rejects(store.ensureTable());
    await store.ensureTable(); assert.equal(calls, 2);
});

const response = () => ({ statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, set(name, value) { this.headers[name] = value; return this; }, json(value) { this.body = value; return this; } });
test("controller returns durable rows and status, and never leaks SQL errors", async () => {
    const recorder = { status: () => ({ latestReceivedAt: 4000, storageDelayed: false, droppedSamples: 0 }) };
    const ok = createDeviceLogController({ recorder, clock: () => 5000, store: { findPage: async () => ({ rows: [{ recordedAt: 5000 }], hasMore: false, nextBefore: null }) } });
    const success = response(); await ok({ query: { plant: "pltb", date: "2026-11-22" } }, success);
    assert.equal(success.statusCode, 200); assert.equal(success.body.meta.intervalMs, 5000);
    assert.equal(success.headers["Cache-Control"], "no-store");
    const invalid = response(); await ok({ query: { plant: "bad" } }, invalid); assert.equal(invalid.statusCode, 400);
    const bad = createDeviceLogController({ recorder, store: { findPage: async () => { throw new Error("secret SQL details"); } } });
    const failure = response(); await bad({ query: { plant: "plts" } }, failure);
    assert.equal(failure.statusCode, 503); assert.ok(!JSON.stringify(failure.body).includes("secret"));
});

test("MQTT reconnects retain one message handler and malformed packets are ignored", async () => {
    const client = new EventEmitter(); client.subscribe = (_, callback) => callback();
    const context = { module: { exports: {} }, require: (name) => {
        if (name === '../smartgrid/runtime') return { config: { telemetryTopics: [] }, service: { setConnected() {}, handlesTopic: () => false } };
        if (name === './mqtt-config') return require('../services/realtime/mqtt-config');
        if (name === '../smartgrid/publish') return { publishOnce() {} };
        assert.equal(name, "mqtt"); return { connect: () => client };
    }, console: { log() {}, warn() {} } };
    vm.runInNewContext(fs.readFileSync(require.resolve("../services/realtime/mqtt.service"), "utf8"), context);
    const messages = [];
    await context.module.exports("mqtt://test", ["test/topic"], (...args) => messages.push(args));
    client.emit("connect"); client.emit("connect"); client.emit("connect");
    assert.equal(client.listenerCount("message"), 1);
    for (const payload of ["bad json", "null", "[]"]) client.emit("message", "app/id/pltb/code", Buffer.from(payload));
    assert.equal(messages.length, 0);
    client.emit("message", "app/id/pltb/code", Buffer.from('{"VOLTAGE":1200}'));
    assert.equal(messages.length, 1); assert.equal(messages[0][1], "pltb");
    assert.equal(messages[0][3].VOLTAGE, 1200);
});
