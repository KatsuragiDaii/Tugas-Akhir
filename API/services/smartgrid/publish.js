// QoS 0 + retain:false: no retained or automatic replay of physical commands.
// MQTT callback confirms local transmission only; service.js waits for readback.
function publishOnce(client, topic, message, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    if (!client?.connected) return reject(new Error('MQTT tidak terhubung.'));
    const timer = setTimeout(() => reject(new Error('Pengiriman MQTT melewati batas waktu.')), timeoutMs);
    try {
      client.publish(topic, JSON.stringify(message), { qos: 0, retain: false }, error => {
        clearTimeout(timer);
        if (error) reject(error); else resolve();
      });
    } catch (error) { clearTimeout(timer); reject(error); }
  });
}
module.exports = { publishOnce };
