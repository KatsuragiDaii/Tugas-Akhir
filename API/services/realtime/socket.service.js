const { Server } = require('socket.io');

module.exports = (host, corsOrigin, callback) => {
  const io = new Server(host, { cors: { origin: corsOrigin, credentials: true } });
  io.on('connection', client => callback(io, client));
  // Set up namespaces at startup even if nobody has visited another page yet.
  return io;
};
