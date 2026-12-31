const { verifyToken } = require("../middleware/verifyToken.middleware");

module.exports = app => {

    var ctrl = require("../controller/log.controller");
    var router = require("express").Router();

    const runtime = require("../services/log/device-log.runtime");
    const { createDeviceLogController } = require("../controller/device-log.controller");
    router.get("/device", verifyToken, createDeviceLogController(runtime));

    router.get("/daily",verifyToken,ctrl.findDaily)

    app.use("/log",router);
    
}
