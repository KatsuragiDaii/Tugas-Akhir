const mqtt = require('mqtt');
const smartgrid = require('../smartgrid/runtime');
const { publishOnce } = require('../smartgrid/publish');
const { mqttErrorMessage } = require('./mqtt-config');

let client;
let socket = null;

module.exports = async ( configuration, topics, callback ) => {
    const settings = typeof configuration === 'string'
        ? { configured: true, url: configuration, protocol: configuration.split(':')[0], options: {} }
        : configuration;
    const report = update => {
        smartgrid.service.setBrokerStatus?.(update);
        if (typeof update.connected === 'boolean') socket?.emit?.('plant:broker', update.connected);
    };
    smartgrid.service.setConnected(false);
    if (!settings?.configured) {
        report({ configured: false, connected: false, status: 'unconfigured', protocol: null,
            error: settings?.error || 'Konfigurasi broker MQTT belum tersedia.' });
        console.warn('MQTT belum dijalankan; periksa konfigurasi broker pada server.');
        return null;
    }
    report({ configured: true, connected: false, status: 'connecting', protocol: settings.protocol, error: null });
    try {
        client = mqtt.connect(settings.url, {
            clientId: `mqtt_${Math.random().toString(16).slice(3)}`, clean: true, connectTimeout: 5000,
            reconnectPeriod: 2000, resubscribe: false, ...settings.options, queueQoSZero: false
        });
    } catch (error) {
        report({ connected: false, status: 'error', error: mqttErrorMessage(error) });
        console.warn('Koneksi MQTT tidak dapat dimulai; periksa konfigurasi broker.');
        return null;
    }

    client.on( "connect", () => {
        smartgrid.service.setConnected(true);
        report({ connected: true, status: 'connected', error: null });
        console.log('Broker MQTT tersambung.');

        const subscriptions = [...new Set([...topics, ...smartgrid.config.telemetryTopics])];
        client.subscribe(subscriptions, function (err, granted) {
            if (err || granted?.some(item => item.qos === 128)) {
                report({ status: 'subscription_error', error: 'Langganan MQTT ditolak atau gagal. Periksa izin baca topik data pada broker.' });
                console.warn('Langganan MQTT gagal; periksa izin topik pada broker.');
            }
        })


    })

    // Register once, not once per reconnect; duplicate listeners would replay
    // telemetry to both the legacy history and the five-second recorder.
    client.on("message", (topic, payload, packet) => {
        if (smartgrid.service.handlesTopic(topic)) {
            let data;
            try { data = JSON.parse(payload.toString()); } catch (_) { data = null; }
            smartgrid.service.receive(topic, data, { retained: Boolean(packet?.retain), qos: packet?.qos });
            return;
        }
        let data;
        try { data = JSON.parse(payload.toString()); }
        catch (_) { console.warn("Pesan MQTT bukan JSON yang valid; diabaikan."); return; }
        if (!data || typeof data !== "object" || Array.isArray(data)) return;
        const split = topic.split("/");
        if (split.length < 4) return;
        callback(socket, split[2], split[3], data);
    });
    client.on("error", error => {
        smartgrid.service.setConnected(false);
        report({ connected: false, status: 'error', error: mqttErrorMessage(error) });
        console.warn('Koneksi MQTT terganggu; periksa status broker pada halaman Smart Grid.');
    });
    const disconnected = status => {
        smartgrid.service.setConnected(false); report({ connected: false, status });
    };
    client.on("offline", () => disconnected('offline'));
    client.on("close", () => disconnected('offline'));
    client.on("reconnect", () => disconnected('reconnecting'));
    return client;
}

module.exports.isBrokerOnline = () => client?.connected === true;
module.exports.setSocketForMQTT = (params) => {
    socket = params;
}

module.exports.publishSmartGrid = (topic, message) => publishOnce(client, topic, message);

module.exports.mqttEmiter = async (params) => {
    const promise = new Promise(
        (resolve,reject) => {
            const json = { [params.data.tag]: params.data.value }
            client.publish(params.command,JSON.stringify(json));
            console.log("realtime/mqtt.service.js",params.command,json)
            resolve({state:true,data:{msg:"emiter ok"}})
        }
    )
    return promise;
}
