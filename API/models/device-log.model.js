const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS device_logs_5s (
    plant VARCHAR(8) NOT NULL,
    recorded_at_ms BIGINT NOT NULL,
    received_at_ms BIGINT NOT NULL,
    terminal_time VARCHAR(100) NULL,
    readings_json TEXT NOT NULL,
    PRIMARY KEY (plant, recorded_at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

function createDeviceLogStore(sql) {
    let ready;
    const query = (statement, values = []) => new Promise((resolve, reject) => {
        sql.query({ sql: statement, timeout: 10000 }, values, (error, rows) => error ? reject(error) : resolve(rows));
    });
    const ensureTable = () => {
        if (!ready) ready = query(CREATE_TABLE_SQL).catch((error) => { ready = undefined; throw error; });
        return ready;
    };
    async function writeBatch(records) {
        if (!records.length) return;
        await ensureTable();
        const values = records.map((row) => [row.plant, row.recordedAt, row.receivedAt, row.terminalTime, JSON.stringify(row.readings)]);
        // Idempotent retries and duplicate MQTT consumers never create extra rows.
        // Existing rows are not overwritten by a later process or a retry.
        await query(`INSERT INTO device_logs_5s (plant, recorded_at_ms, received_at_ms, terminal_time, readings_json)
            VALUES ? ON DUPLICATE KEY UPDATE recorded_at_ms = recorded_at_ms`, [values]);
    }
    async function findPage({ plant, from, to, before, limit }) {
        await ensureTable();
        const cursor = before === null ? "" : " AND recorded_at_ms < ?";
        const params = [plant, from, to, ...(before === null ? [] : [before]), limit + 1];
        const found = await query(`SELECT recorded_at_ms, received_at_ms, terminal_time, readings_json FROM device_logs_5s
            WHERE plant = ? AND recorded_at_ms >= ? AND recorded_at_ms < ?${cursor}
            ORDER BY recorded_at_ms DESC LIMIT ?`, params);
        const rows = found.slice(0, limit).map((row) => ({
            recordedAt: Number(row.recorded_at_ms), receivedAt: Number(row.received_at_ms),
            terminalTime: row.terminal_time, readings: JSON.parse(row.readings_json),
        }));
        const hasMore = found.length > limit;
        return { rows, hasMore, nextBefore: hasMore ? rows.at(-1).recordedAt : null };
    }
    return { ensureTable, writeBatch, findPage };
}

module.exports = { CREATE_TABLE_SQL, createDeviceLogStore };
