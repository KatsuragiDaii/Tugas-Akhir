const { readSharedConfig, createSharedGridService } = require('./shared');
const config = readSharedConfig(process.env);
const service = createSharedGridService({ config,
  publish: (topic, message) => require('../realtime/mqtt.service').publishSmartGrid(topic, message) });
module.exports = { config, service };
