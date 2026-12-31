const { SOURCE_DEFINITIONS, decodeRegisters } = require('./protocol');

// Raw, unsigned Modbus values published by the HMI. Decimal strings are
// intentional: MQTTX shows "2399", which represents 23.99 V, not 2399 V.
function decodeHmiTags(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Paket HMI harus berupa objek JSON.');
  // Keep only the known, validated registers, preserving strings such as "0000"
  // for comparison with MQTTX. Never forward the entire broker payload.
  const rawTags = {};
  const read = (name, required = false) => {
    const key = `ESP32_MB_${name}`;
    if (!Object.hasOwn(payload, key)) {
      if (required) throw new Error(`Field ${key} belum diterima.`);
      return null;
    }
    const raw = payload[key];
    const value = typeof raw === 'string' && /^\d{1,5}$/.test(raw) ? Number(raw) : raw;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 65535) {
      throw new Error(`Field ${key} harus berupa register uint16.`);
    }
    rawTags[key] = raw;
    return value;
  };
  const scale = (value, divisor) => value === null ? null : value / divisor;
  const targetVoltage = read('TARGET_V', true) / 100;
  const resetFault = read('CMD_RESET_FAULT');
  const overloadSource = read('LS_SOURCE_OVERLOAD'), suggestedDonor = read('LS_SUGGESTED_DONOR');
  if (overloadSource !== null && ![0, 1, 2, 99].includes(overloadSource)) throw new Error('Kode overload HMI tidak dikenal.');
  if (suggestedDonor !== null && ![0, 1, 2, 88, 99].includes(suggestedDonor)) throw new Error('Kode donor HMI tidak dikenal.');
  const telemetryWarnings = [];
  const sources = SOURCE_DEFINITIONS.map(source => {
    const get = (suffix, required = false) => read(`${source.name}_${suffix}`, required);
    const status = get('STATUS', true);
    if (![0, 1, 2].includes(status)) throw new Error(`Status ${source.name} tidak dikenal.`);
    const vin = scale(get('VIN'), 100), vout = scale(get('VOUT'), 100), iout = scale(get('IOUT'), 1000);
    if (vin === null) telemetryWarnings.push(`Tegangan masuk ${source.name} belum diterima (ESP32_MB_${source.name}_VIN).`);
    if (vout === null) telemetryWarnings.push(`Tegangan keluar ${source.name} belum diterima (ESP32_MB_${source.name}_VOUT).`);
    if (iout === null) telemetryWarnings.push(`Arus ${source.name} belum diterima (ESP32_MB_${source.name}_IOUT).`);
    return { ...source, status, vout, iout, vin,
      power: vout === null || iout === null ? null : vout * iout,
      efficiency: scale(get('EFF'), 100), kp: scale(get('KP'), 10), ki: scale(get('KI'), 10), kd: scale(get('KD'), 10),
      ovp: scale(get('OVP'), 100), ocp: scale(get('OCP'), 1000) };
  });
  if (!sources.some(source => source.vout !== null || source.iout !== null)) throw new Error('Paket HMI belum memuat pengukuran tegangan atau arus.');
  // Never merge a partial packet with old values. An absent field stays unknown,
  // even when the previous packet contained it. Device timestamps are not liveness.
  const terminalTime = typeof payload._terminalTime === 'string' &&
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,3})?$/.test(payload._terminalTime) ? payload._terminalTime : null;
  const groupName = typeof payload._groupName === 'string' && /^[\w.-]{1,64}$/.test(payload._groupName) ? payload._groupName : null;
  return { targetVoltage, resetFault, overloadSource, suggestedDonor, sources, telemetryWarnings,
    telemetryFormat: 'hmi-tags', rawTags, terminalTime, groupName };
}

function decodeTelemetry(payload) {
  if (payload && Object.hasOwn(payload, 'registers')) {
    if (Object.keys(payload).some(key => key.startsWith('ESP32_MB_'))) throw new Error('Paket memuat dua format telemetri yang berbeda.');
    return { ...decodeRegisters(payload), telemetryFormat: 'registers', telemetryWarnings: [],
      resetFault: payload.registers[1], rawRegisters: payload.registers.slice() };
  }
  return decodeHmiTags(payload);
}

module.exports = { decodeTelemetry, decodeHmiTags };
