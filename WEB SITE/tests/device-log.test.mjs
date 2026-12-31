import test from "node:test";
import assert from "node:assert/strict";
import { buildDeviceLogCsv, fetchDeviceLogDay, deviceLogDate, deviceLogTime, formatLogNumber } from "../src/lib/device-log.js";

const parameters = [{ key: "voltage", label: "Voltage", chartUnit: "V" }, { key: "current", label: "Current", chartUnit: "A" }];
const row = (time, voltage = 12) => ({ recordedAt: time, receivedAt: time - 100, terminalTime: null, readings: { voltage, current: null } });

test("time and day are consistently WIB across the UTC date boundary", () => {
  const time = Date.parse("2026-11-21T17:00:05Z");
  assert.equal(deviceLogDate(time), "2026-11-22");
  assert.equal(deviceLogTime(time), "2026-11-22 00:00:05");
});
test("missing sensors display a dash, while real zeros and decimal values remain distinguishable", () => {
  for (const value of [null, undefined, NaN, Infinity, ""]) assert.equal(formatLogNumber(value), "—");
  assert.equal(formatLogNumber(0), "0.00");
  assert.equal(formatLogNumber(12.345), "12.35");
  assert.equal(formatLogNumber(4, 0), "4");
});
test("CSV retains measurement precision, empty missing fields, and chronological timestamps", () => {
  const csv = buildDeviceLogCsv(parameters, [row(10000, -1.23456), row(5000, 0)]);
  assert.ok(csv.startsWith("\uFEFFNo,Waktu log (WIB)"));
  const lines = csv.split("\r\n");
  assert.match(lines[1], /07:00:05/); assert.match(lines[1], /,0,$/);
  assert.match(lines[2], /,-1\.23456,$/);
  assert.ok(csv.endsWith("\r\n"));
});
test("CSV quotes device text and prevents device timestamps from becoming spreadsheet formulas", () => {
  const malicious = { ...row(5000), terminalTime: '=HYPERLINK("https://example.invalid","x")' };
  const csv = buildDeviceLogCsv(parameters, [malicious]);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
});
test("a full day export follows exclusive cursors beyond the displayed page and deduplicates rows", async () => {
  const calls = [], progress = [];
  const pages = [
    { data: [row(20000), row(15000)], meta: { hasMore: true, nextBefore: 15000 } },
    { data: [row(15000), row(10000)], meta: { hasMore: true, nextBefore: 10000 } },
    { data: [row(5000)], meta: { hasMore: false, nextBefore: null } },
  ];
  const records = await fetchDeviceLogDay(async (params) => { calls.push(params); return pages.shift(); }, { plant: "plts", date: "2026-11-22" }, (count) => progress.push(count));
  assert.deepEqual(calls.map((params) => params.before), [undefined, 15000, 10000]);
  assert.ok(calls.every((params) => params.limit === 200 && params.plant === "plts"));
  assert.deepEqual(records.map((item) => item.recordedAt), [20000, 15000, 10000, 5000]);
  assert.deepEqual(progress, [2, 3, 4]);
});
test("export aborts between pages and does not create requests after logout or cancellation", async () => {
  const controller = new AbortController(); let calls = 0;
  await assert.rejects(fetchDeviceLogDay(async () => { calls++; controller.abort(); return { data: [row(5000)], meta: { hasMore: true, nextBefore: 5000 } }; }, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(calls, 1);
});
test("an invalid repeated cursor fails instead of looping forever", async () => {
  let calls = 0;
  await assert.rejects(fetchDeviceLogDay(async () => { calls++; return { data: [row(5000)], meta: { hasMore: true, nextBefore: 5000 } }; }, {}), /tidak dapat dilanjutkan/);
  assert.equal(calls, 2);
});
test("database failures do not silently produce a partial CSV export", async () => {
  let calls = 0;
  await assert.rejects(fetchDeviceLogDay(async () => {
    if (calls++) throw new Error("server unavailable");
    return { data: [row(5000)], meta: { hasMore: true, nextBefore: 5000 } };
  }, {}), /server unavailable/);
});
