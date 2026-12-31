const fs = require('node:fs');

// Server-side configuration only. Never expose the URL, password or certificates
// in HTTP responses or logs: URLs can themselves contain private information.
function readMqttConfig(env, readFile = fs.readFileSync) {
  const invalid = error => ({ configured: false, error, protocol: null, url: null, options: {} });
  try {
    const suppliedUrl = (env.MQTT_URL || '').trim();
    let url;
    if (suppliedUrl) {
      try { url = new URL(suppliedUrl); } catch (_) { return invalid('Format MQTT_URL tidak valid.'); }
    } else {
      const host = (env.MQTT_BROKER_HOST || '').trim();
      if (!host) return invalid('Alamat broker MQTT belum dikonfigurasi pada server.');
      if (/[\s/@?#]/.test(host)) return invalid('MQTT_BROKER_HOST harus berisi hostname atau alamat IP saja.');
      const protocol = (env.MQTT_PROTOCOL || 'mqtt').trim();
      const port = (env.MQTT_PORT || ({ mqtt: '1883', mqtts: '8883', ws: '80', wss: '443' })[protocol] || '').trim();
      if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) return invalid('Port broker MQTT harus berupa angka 1–65535.');
      try { url = new URL(`${protocol}://${host}:${port}`); } catch (_) { return invalid('Hostname atau port broker MQTT tidak valid.'); }
    }
    const protocol = url.protocol.slice(0, -1);
    if (!['mqtt', 'mqtts', 'ws', 'wss'].includes(protocol) || !url.hostname || url.hash || url.search) return invalid('Gunakan URL mqtt, mqtts, ws, atau wss tanpa query/fragment.');
    if (url.username || url.password) return invalid('Isi kredensial melalui MQTT_USERNAME dan MQTT_PASSWORD, bukan di dalam URL.');
    if (url.port && (!/^\d+$/.test(url.port) || Number(url.port) < 1 || Number(url.port) > 65535)) return invalid('Port broker MQTT tidak valid.');
    if (['mqtt', 'mqtts'].includes(protocol) && !['', '/'].includes(url.pathname)) return invalid('MQTT TCP tidak memakai path URL; gunakan hostname dan port broker.');
    const tls = ['mqtts', 'wss'].includes(protocol);
    const options = { clean: true, protocolVersion: 4, keepalive: 30, connectTimeout: 5000,
      reconnectPeriod: 2000, resubscribe: false, queueQoSZero: false };
    if (env.MQTT_USERNAME) options.username = env.MQTT_USERNAME;
    if (env.MQTT_PASSWORD) {
      if (!options.username) return invalid('MQTT_USERNAME diperlukan bila MQTT_PASSWORD diisi.');
      options.password = env.MQTT_PASSWORD;
    }
    if (env.MQTT_CLIENT_ID) {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(env.MQTT_CLIENT_ID)) return invalid('MQTT_CLIENT_ID hanya boleh memuat huruf, angka, garis bawah, atau tanda hubung.');
      options.clientId = env.MQTT_CLIENT_ID;
    }
    const ca = (env.MQTT_TLS_CA_FILE || '').trim(), cert = (env.MQTT_TLS_CERT_FILE || '').trim(), key = (env.MQTT_TLS_KEY_FILE || '').trim();
    if ((ca || cert || key) && !tls) return invalid('Berkas sertifikat memerlukan koneksi mqtts atau wss.');
    if (Boolean(cert) !== Boolean(key)) return invalid('Sertifikat dan private key MQTT TLS harus diisi berpasangan.');
    if (tls) {
      options.rejectUnauthorized = true;
      try {
        if (ca) options.ca = readFile(ca);
        if (cert) { options.cert = readFile(cert); options.key = readFile(key); }
      } catch (_) { return invalid('Berkas sertifikat MQTT TLS tidak dapat dibaca pada server.'); }
      if (protocol === 'wss') {
        options.wsOptions = { rejectUnauthorized: true };
        for (const field of ['ca', 'cert', 'key']) if (options[field]) options.wsOptions[field] = options[field];
      }
    }
    return { configured: true, error: null, protocol, url: url.toString(), options };
  } catch (_) { return invalid('Konfigurasi broker MQTT tidak valid.'); }
}

function mqttErrorMessage(error) {
  const code = String(error?.code ?? error?.returnCode ?? '');
  if (['4', '5', '134', '135'].includes(code)) return 'Broker menolak autentikasi. Periksa username, password, dan izin akun MQTT.';
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) return 'Nama broker tidak dapat ditemukan. Periksa alamat broker dan DNS server.';
  if (code === 'ECONNREFUSED') return 'Koneksi broker ditolak. Periksa port dan layanan broker.';
  if (code === 'ETIMEDOUT') return 'Koneksi broker melewati batas waktu. Periksa jaringan server ke broker.';
  if (/CERT|TLS|SELF_SIGNED|VERIFY_LEAF/.test(code)) return 'Verifikasi TLS broker gagal. Periksa sertifikat CA, hostname, dan waktu server.';
  return 'Koneksi MQTT terganggu. Periksa broker, jaringan, dan pengaturan autentikasi.';
}

module.exports = { readMqttConfig, mqttErrorMessage };
