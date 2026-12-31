-- Optional manual setup if the API database user cannot CREATE tables.
-- The API otherwise creates this table automatically on first read/write.
-- Existing daily telemetry tables are retained.
CREATE TABLE IF NOT EXISTS device_logs_5s (
    plant VARCHAR(8) NOT NULL,
    recorded_at_ms BIGINT NOT NULL,
    received_at_ms BIGINT NOT NULL,
    terminal_time VARCHAR(100) NULL,
    readings_json TEXT NOT NULL,
    PRIMARY KEY (plant, recorded_at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
