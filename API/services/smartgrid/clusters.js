const { readConfig } = require('./protocol');
const { createSmartGridService, SmartGridError } = require('./service');

const CLUSTER_IDS = Object.freeze(['A', 'B', 'C']);

function readClusterConfig(env) {
  const clusters = CLUSTER_IDS.map(id => {
    // The former single ESP32 configuration is an explicit migration path for A only.
    const useLegacy = id === 'A' && env.SMARTGRID_A_TELEMETRY_TOPIC == null && env.SMARTGRID_A_COMMAND_TOPIC == null;
    const config = readConfig(useLegacy ? env : {
      SMARTGRID_TELEMETRY_TOPIC: env[`SMARTGRID_${id}_TELEMETRY_TOPIC`],
      SMARTGRID_COMMAND_TOPIC: env[`SMARTGRID_${id}_COMMAND_TOPIC`],
    });
    return { id, ...config, configurationError: config.configured ? null : `Pasangan topik MQTT Cluster ${id} belum valid.` };
  });
  // A telemetry topic must never also be another ESP32's command/telemetry topic.
  const owners = new Map();
  for (const cluster of clusters) for (const topic of [cluster.telemetryTopic, cluster.commandTopic]) {
    if (topic) owners.set(topic, [...(owners.get(topic) || []), cluster.id]);
  }
  for (const cluster of clusters) {
    if ([cluster.telemetryTopic, cluster.commandTopic].some(topic => topic && owners.get(topic).length > 1)) {
      cluster.configured = false;
      cluster.configurationError = `Topik Cluster ${cluster.id} bertabrakan. Gunakan topik unik untuk setiap ESP32.`;
    }
  }
  return { clusters, telemetryTopics: clusters.filter(c => c.configured).map(c => c.telemetryTopic) };
}

function createClusterService({ config, publish, now = Date.now, makeId }) {
  const services = new Map(config.clusters.map(cluster => [cluster.id,
    createSmartGridService({ config: cluster, publish, now, ...(makeId ? { makeId } : {}) })]));
  const state = () => ({ schemaVersion: 2, serverTime: now(), clusters: config.clusters.map(cluster => ({
    id: cluster.id, configurationError: cluster.configurationError, ...services.get(cluster.id).state(),
  })) });
  return {
    state,
    handlesTopic: topic => config.clusters.some(c => c.telemetryTopic && c.telemetryTopic === topic),
    receive(topic, payload, metadata = {}) {
      const cluster = config.clusters.find(c => c.configured && c.telemetryTopic === topic);
      return cluster ? services.get(cluster.id).receive(payload, metadata) : false;
    },
    setConnected(value) { for (const service of services.values()) service.setConnected(value); },
    async send(clusterId, kind, value) {
      if (!CLUSTER_IDS.includes(clusterId)) throw new SmartGridError(400, 'Pilih cluster A, B, atau C secara eksplisit.');
      await services.get(clusterId).send(kind, value);
      return state();
    },
  };
}

module.exports = { CLUSTER_IDS, readClusterConfig, createClusterService };
