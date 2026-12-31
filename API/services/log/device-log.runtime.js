const mysql = require("mysql");
const config = require("../../config/db.config");
const { createDeviceLogStore } = require("../../models/device-log.model");
const { createDeviceLogRecorder } = require("./device-log-recorder");

// A small pool lets a temporary SQL disconnection recover on a later tick.
// It uses the same existing database; credentials are never logged here.
const pool = mysql.createPool({
    host: config.HOST, user: config.USER, password: config.PASSWORD, database: config.DB,
    connectionLimit: 2, queueLimit: 20, connectTimeout: 10000, acquireTimeout: 10000,
    supportBigNumbers: true, bigNumberStrings: true,
});
const store = createDeviceLogStore(pool);
const recorder = createDeviceLogRecorder({
    writeBatch: store.writeBatch,
    onError: () => console.error("Penyimpanan log 5 detik tertunda. Periksa layanan MySQL dan hak akses tabel device_logs_5s."),
});
function start(server) {
    recorder.start();
    server.once("close", () => { recorder.stop(); pool.end(); });
}

module.exports = { store, recorder, start };
