const SOURCE_DEFINITIONS = Object.freeze([
  { id: 0, key: 'pltmh', name: 'PLTMH', offset: 4 },
  { id: 1, key: 'plts', name: 'PLTS', offset: 14 },
  { id: 2, key: 'pltb', name: 'PLTB', offset: 24 },
]);
// The previous Smart Grid UI used a 5 V minimum. The firmware map only
// specifies scaling, not a safe lower bound: retain that existing UI limit.
const LIMITS = Object.freeze({ minVoltage: 5, maxVoltage: 24, staleAfterMs: 8000, commandTimeoutMs: 10000 });
const CONTROL_ROLES = Object.freeze(['root', 'admin', 'dosen', 'asisten']);
const READ_ROLES = Object.freeze([...CONTROL_ROLES, 'praktikan', 'plts', 'pltmh', 'pltb']);

function decodeRegisters(payload) {
  const r = payload?.registers;
  if (!Array.isArray(r) || r.length !== 34 || !Array.from(r).every(v => Number.isInteger(v) && v >= 0 && v <= 65535)) {
    throw new Error('Telemetri harus berisi 34 holding register uint16.');
  }
  if (![0, 1, 2, 99].includes(r[2]) || ![0, 1, 2, 88, 99].includes(r[3])) {
    throw new Error('Kode overload atau donor tidak dikenal.');
  }
  const sources = SOURCE_DEFINITIONS.map(source => {
    const n = source.offset;
    if (![0, 1, 2].includes(r[n + 4])) throw new Error(`Status ${source.name} tidak dikenal.`);
    const vout = r[n + 1] / 100;
    const iout = r[n + 2] / 1000;
    return { ...source, vin: r[n] / 100, vout, iout, power: vout * iout,
      efficiency: r[n + 3] / 100, status: r[n + 4],
      kp: r[n + 5] / 10, ki: r[n + 6] / 10, kd: r[n + 7] / 10,
      ovp: r[n + 8] / 100, ocp: r[n + 9] / 1000 };
  });
  return { targetVoltage: r[0] / 100, overloadSource: r[2], suggestedDonor: r[3], sources };
}

function encodeTarget(voltage) {
  if (typeof voltage !== 'number' || !Number.isFinite(voltage) || voltage < LIMITS.minVoltage || voltage > LIMITS.maxVoltage ||
      Math.abs(voltage * 100 - Math.round(voltage * 100)) > 1e-7) {
    throw new Error('Target harus berupa angka 5–24 V dengan maksimal dua angka desimal.');
  }
  return { address: 0, value: Math.round(voltage * 100) };
}

function encodeReset(sourceId) {
  if (![0, 1, 2].includes(sourceId)) throw new Error('ID pembangkit harus 0 (PLTMH), 1 (PLTS), atau 2 (PLTB).');
  return { address: 1, value: sourceId };
}

function readConfig(env) {
  const telemetryTopic = (env.SMARTGRID_TELEMETRY_TOPIC || '').trim();
  const commandTopic = (env.SMARTGRID_COMMAND_TOPIC || '').trim();
  const commandFormat = (env.SMARTGRID_COMMAND_FORMAT || 'register-write').trim();
  const validTopic = topic => topic.length > 0 && topic.length <= 256 && !/[+#\u0000]/.test(topic);
  const configured = validTopic(telemetryTopic) && telemetryTopic !== commandTopic;
  const commandConfigured = configured && validTopic(commandTopic) && ['register-write', 'hmi-tags'].includes(commandFormat);
  return { telemetryTopic, commandTopic, configured, commandConfigured, commandFormat,
    commandFormatExplicit: Boolean(env.SMARTGRID_COMMAND_FORMAT?.trim()) };
}

module.exports = { SOURCE_DEFINITIONS, LIMITS, CONTROL_ROLES, READ_ROLES, decodeRegisters, encodeTarget, encodeReset, readConfig };
