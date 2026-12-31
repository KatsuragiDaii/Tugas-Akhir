const { INTERVAL_MS, normalizePacket } = require("./device-log-data");

// One recorder per API process, independent of browser sessions. The unique SQL
// key also prevents duplicate rows if two API processes observe the same slot.
function createDeviceLogRecorder({
    writeBatch, clock = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
    onError = () => {}, maxPending = 2160,
}) {
    const latest = new Map(), lastSeen = new Map();
    const pending = [];
    let lastBucket = -1, running = false, timer, writing = null;
    let storageDelayed = false, droppedSamples = 0;

    function observe(group, packet) {
        const normalized = normalizePacket(group, packet);
        if (!normalized) return false;
        const receivedAt = clock();
        latest.set(normalized.plant, { ...normalized, receivedAt });
        lastSeen.set(normalized.plant, receivedAt);
        return true;
    }

    function drain() {
        if (writing) return writing;
        if (!pending.length) return Promise.resolve();
        const batch = pending.slice(0, 300);
        writing = Promise.resolve().then(() => writeBatch(batch)).then(() => {
            // Remove only this acknowledged batch; concurrent ticks may enqueue more.
            const acknowledged = new Set(batch);
            for (let i = pending.length - 1; i >= 0; i--) if (acknowledged.has(pending[i])) pending.splice(i, 1);
            storageDelayed = pending.length > 0;
        }).catch((error) => {
            storageDelayed = true;
            onError(error);
        }).finally(() => { writing = null; });
        return writing;
    }

    function flush() {
        const now = clock();
        const bucket = Math.floor(now / INTERVAL_MS) * INTERVAL_MS;
        if (bucket > lastBucket) {
            lastBucket = bucket;
            for (const [plant, snapshot] of latest) {
                // Do not carry an old sample forward after a pause, disconnect,
                // event-loop stall, or an interval with no new telemetry.
                // A callback delayed past its boundary must not backdate a packet
                // received after that boundary; leave it for the next interval.
                if (snapshot.receivedAt > bucket) continue;
                if (now - snapshot.receivedAt <= INTERVAL_MS) {
                    pending.push({ ...snapshot, recordedAt: bucket });
                }
                latest.delete(plant);
            }
            if (pending.length > maxPending) {
                droppedSamples += pending.length - maxPending;
                pending.splice(0, pending.length - maxPending);
                storageDelayed = true;
                onError(new Error("Device log buffer is full; oldest unsaved samples were dropped."));
            }
        }
        return drain();
    }

    function schedule() {
        if (!running) return;
        const delay = INTERVAL_MS - (clock() % INTERVAL_MS);
        timer = setTimer(() => {
            if (!running) return;
            // Schedule the next boundary independently of SQL latency.
            flush();
            schedule();
        }, delay);
        timer?.unref?.();
    }
    const start = () => { if (!running) { running = true; schedule(); } };
    const stop = () => { running = false; clearTimer(timer); };
    const status = (plant) => ({ latestReceivedAt: lastSeen.get(plant) ?? null, storageDelayed, droppedSamples, pendingSamples: pending.length });
    return { observe, flush, start, stop, status };
}

module.exports = { createDeviceLogRecorder };
