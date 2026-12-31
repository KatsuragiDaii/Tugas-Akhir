const { parseLogQuery, INTERVAL_MS, TIMEZONE } = require("../services/log/device-log-data");

function createDeviceLogController({ store, recorder, clock = Date.now }) {
    return async (request, response) => {
        let params;
        try {
            const all = request.query.date === "all";
            params = parseLogQuery(all ? {...request.query, date: undefined} : request.query, clock());
            if (all) Object.assign(params, {date:"all", from:0, to:Number.MAX_SAFE_INTEGER});
        }
        catch (error) { return response.status(400).json({ error: true, message: error.message }); }
        try {
            const page = await store.findPage(params);
            response.set("Cache-Control", "no-store");
            return response.json({ error: false, data: page.rows, meta: {
                plant: params.plant, date: params.date, intervalMs: INTERVAL_MS, timezone: TIMEZONE,
                hasMore: page.hasMore, nextBefore: page.nextBefore, serverTime: clock(),
                ...recorder.status(params.plant),
            } });
        } catch (_) {
            return response.status(503).json({ error: true, message: "Log alat belum dapat dibaca. Periksa layanan penyimpanan di server." });
        }
    };
}

module.exports = { createDeviceLogController };
