const { readConfig } = require('./protocol');
const { createSmartGridService } = require('./service');

// One HMI payload measures the three shared generators. A/B/C are destination
// clusters, not additional copies of these sensors or independent ESP32s.
function readSharedConfig(env) {
  const config = readConfig(env);
  return { ...config, telemetryTopics: config.configured ? [config.telemetryTopic] : [] };
}
function createSharedGridService({ config, publish, now = Date.now, makeId }) {
  const listeners = new Set();
  let deadline, brokerChanged = false;
  const grid = createSmartGridService({ config, publish, now, makeId, onChange: notify });
  // Only the laboratory's public measurement topic is intended for display.
  const publicTopic = config.configured && config.telemetryTopic === 'data/telu/smartgrid/01' ? config.telemetryTopic : null;
  const broker = { configured:null, connected:false, status:'starting', protocol:null, error:null, updatedAt:now() };
  const state = () => ({ schemaVersion:3, serverTime:now(), broker:{...broker}, grid:{ ...grid.state(), telemetryTopic:publicTopic },
    distribution:{mode:'planning', hardwareSwitchingAvailable:false} });

  // A silent device and a command with no readback must both change state
  // without a new MQTT packet or a client polling the HTTP endpoint.
  function schedule({ grid: value }) {
    clearTimeout(deadline);
    const staleAt = value.online ? value.snapshot.receivedAt + value.limits.staleAfterMs : Infinity;
    const timeoutAt = ['publishing','waiting'].includes(value.command?.status) ? value.command.expiresAt : Infinity;
    const next = Math.min(staleAt, timeoutAt);
    if (Number.isFinite(next)) {
      deadline = setTimeout(notify, Math.max(1, next - now()));
      deadline.unref();
    }
  }
  function notify() {
    brokerChanged = false;
    if (!listeners.size) return;
    const value = state();
    schedule(value);
    for (const listener of listeners) listener(value);
  }
  // MQTT reports connection and broker metadata in the same event. Combine
  // those updates, but deliver each individual telemetry packet immediately.
  function notifyBroker() {
    if (brokerChanged || !listeners.size) return;
    brokerChanged = true;
    queueMicrotask(() => { if (brokerChanged) notify(); });
  }
  return {
    state,
    subscribe(listener) {
      listeners.add(listener);
      const initial = state();
      if (listeners.size === 1) schedule(initial);
      listener(initial);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) clearTimeout(deadline);
      };
    },
    handlesTopic: topic => Boolean(config.telemetryTopic && topic === config.telemetryTopic),
    receive(topic, payload, metadata = {}) { return topic === config.telemetryTopic ? grid.receive(payload, metadata) : false; },
    setConnected(value) {
      grid.setConnected(value);
      broker.connected = Boolean(value);
      notifyBroker();
    },
    setBrokerStatus(update) {
      for (const key of ['configured','connected','status','protocol','error']) if (Object.hasOwn(update,key)) broker[key] = update[key];
      broker.updatedAt = now();
      notifyBroker();
    },
    async send(kind, value) { await grid.send(kind, value); return state(); },
  };
}
module.exports = { readSharedConfig, createSharedGridService };
