const jwt = require('jsonwebtoken');
const { authorizeGrid } = require('../../middleware/smartgrid-auth');

function attachSmartGridSocket(io, service, verify = (token, done) => jwt.verify(token, process.env.SECRET_KEY, done)) {
  const channel = io.of('/smartgrid');
  channel.use((client, next) => {
    if (client.conn.transport.name !== 'websocket') {
      return next(Object.assign(new Error('Smart Grid memerlukan WebSocket.'), { data: { status: 426 } }));
    }
    authorizeGrid(client.handshake.auth?.token, verify, true, (error, user) => {
      if (error) return next(Object.assign(new Error(error.message), { data: { status: error.status } }));
      client.data.accountId = user.id;
      client.data.expiresAt = Number.isFinite(user.exp) ? user.exp * 1000 : Infinity;
      next();
    });
  });

  // Only server-to-client telemetry. Target and reset still require an HTTP
  // request with its own authorization and a fresh hardware reading.
  channel.on('connection', client => {
    let expiryTimer;
    const expire = () => {
      const remaining = client.data.expiresAt - Date.now();
      if (remaining <= 0) {
        client.emit('smartgrid:expired');
        client.disconnect();
      } else if (Number.isFinite(remaining)) {
        expiryTimer = setTimeout(expire, Math.min(remaining, 2147483647));
        expiryTimer.unref();
      }
    };
    expire();
    if (!client.connected) return;
    const unsubscribe = service.subscribe(state => {
      if (Date.now() < client.data.expiresAt) client.emit('smartgrid:state', state);
    });
    client.once('disconnect', () => {
      clearTimeout(expiryTimer);
      unsubscribe();
    });
  });
  return channel;
}

module.exports = { attachSmartGridSocket };
