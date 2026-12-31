const { randomUUID } = require('node:crypto');
const { LIMITS, encodeTarget, encodeReset } = require('./protocol');
const { decodeTelemetry } = require('./hmi');

class SmartGridError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function createSmartGridService({ config, publish, now = Date.now, makeId = randomUUID, onChange = () => {} }) {
  let connected = false;
  let validSinceConnect = false;
  let sequence = 0;
  let snapshot = null;
  let command = null;
  let telemetryError = null;
  const pending = () => command && ['publishing', 'waiting'].includes(command.status);
  const online = () => config.configured && connected && validSinceConnect && !telemetryError && snapshot && now() - snapshot.receivedAt < LIMITS.staleAfterMs;
  const controlReason = () => {
    if (!(config.commandConfigured ?? (config.configured && config.commandTopic))) return 'Mode pemantauan. Topik dan format perintah ESP32/HMI belum dikonfigurasi untuk kontrol.';
    if (snapshot?.telemetryFormat === 'hmi-tags' && !config.commandFormatExplicit) return 'Pemantauan HMI tersedia. Pengelola perlu menentukan format perintah yang diterima alat sebelum kontrol digunakan.';
    return null;
  };
  const expire = () => {
    if (pending() && now() >= command.expiresAt) command = { ...command, status: 'timeout', message: 'Belum ada konfirmasi dari alat. Periksa pembacaan terbaru sebelum mengirim ulang.' };
  };
  function confirm() {
    expire();
    if (command?.status !== 'waiting' || !online() || snapshot.sequence <= command.afterSequence) return;
    const matched = command.kind === 'target'
      ? Math.round(snapshot.targetVoltage * 100) === command.value
      : [0, 1].includes(snapshot.sources.find(s => s.id === command.value)?.status);
    if (matched) command = { ...command, status: 'confirmed', confirmedAt: snapshot.receivedAt,
      message: command.kind === 'target' ? 'Target telah terbaca kembali dari alat. Pantau Vout untuk tegangan aktual.' : 'Status FAULT telah berubah pada pembacaan alat.' };
  }
  const state = () => {
    expire();
    return { serverTime: now(), configured: config.configured, connected, online: Boolean(online()), limits: LIMITS,
      ageMs: snapshot ? Math.max(0, now() - snapshot.receivedAt) : null,
      snapshot, command: command ? { ...command } : null, telemetryError,
      controlConfigured: !controlReason(), controlUnavailableReason: controlReason() };
  };
  function receive(payload, metadata = {}) {
    // A retained packet is historical, not evidence that hardware is online.
    if (!config.configured || !connected || metadata.retained) return false;
    let data;
    try { data = decodeTelemetry(payload); }
    catch (error) { telemetryError = error.message; onChange(); return false; }
    const qos = [0, 1, 2].includes(metadata.qos) ? metadata.qos : null;
    snapshot = { ...data, qos, receivedAt: now(), sequence: ++sequence };
    validSinceConnect = true;
    telemetryError = null;
    confirm();
    onChange();
    return true;
  }
  async function send(kind, input) {
    expire();
    let write;
    try {
      if (kind === 'target') write = encodeTarget(input);
      else if (kind === 'reset') write = encodeReset(input);
      else throw new Error('Jenis perintah tidak dikenal.');
    } catch (error) { throw new SmartGridError(400, error.message); }
    if (!config.configured) throw new SmartGridError(503, 'Topik MQTT Smart Grid belum dikonfigurasi di server.');
    if (controlReason()) throw new SmartGridError(503, controlReason());
    if (!online() || telemetryError) throw new SmartGridError(503, 'Perintah membutuhkan telemetri terbaru dan koneksi alat yang aktif.');
    if (pending()) throw new SmartGridError(409, 'Tunggu perintah sebelumnya selesai atau mencapai batas waktu.');
    if (kind === 'reset' && snapshot.sources.find(s => s.id === input).status !== 2) throw new SmartGridError(409, 'Reset hanya tersedia untuk pembangkit berstatus FAULT.');
    if (kind === 'target' && Math.round(snapshot.targetVoltage * 100) === write.value) throw new SmartGridError(409, 'Target tersebut sudah terbaca di alat.');
    const issuedAt = now();
    const id = makeId();
    command = { id, kind, ...write, status: 'publishing', issuedAt, expiresAt: issuedAt + LIMITS.commandTimeoutMs,
      afterSequence: snapshot.sequence, message: 'Mengirim perintah ke jalur MQTT.' };
    onChange();
    try {
      const message = config.commandFormat === 'hmi-tags'
        ? { [kind === 'target' ? 'ESP32_MB_TARGET_V' : 'ESP32_MB_CMD_RESET_FAULT']: write.value }
        : { version: 1, requestId: id, command: 'write_single_register', ...write, issuedAt, expiresAt: command.expiresAt };
      await publish(config.commandTopic, message);
      expire();
      if (command.id === id && command.status === 'publishing') {
        command = { ...command, status: 'waiting', message: 'Perintah dikirim; menunggu pembacaan balik dari alat.' };
        confirm();
      }
    } catch (_) {
      if (command.id === id) command = { ...command, status: 'failed', message: 'Pengiriman gagal. Periksa koneksi dan pembacaan alat sebelum mencoba lagi.' };
      throw new SmartGridError(503, 'Pengiriman MQTT gagal; perintah tidak dikirim ulang otomatis.');
    } finally {
      onChange();
    }
    return state();
  }
  return { state, receive, send,
    setConnected(value) { connected = Boolean(value); validSinceConnect = false; } };
}

module.exports = { createSmartGridService, SmartGridError };
