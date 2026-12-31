import { io } from 'socket.io-client';

export const streamLabels = {
  connecting: 'Menghubungkan WebSocket',
  connected: 'WebSocket terhubung',
  reconnecting: 'WebSocket menyambung ulang',
  blocked: 'Akses WebSocket ditolak',
  unavailable: 'WebSocket tidak tersedia',
};

// One namespace and one set of listeners per page session, including reconnects.
// Never put the JWT in the URL or queue device commands in Socket.IO.
export function openSmartGridStream({ token, onState, onStatus, host, connect = io, now = Date.now }) {
  const origin = host || import.meta.env?.VITE_SOCKET_SERVER_HOST || import.meta.env?.VITE_API_SERVER_HOST || '';
  const socket = connect(`${origin.replace(/\/+$/, '')}/smartgrid`, {
    autoConnect: false, forceNew: true, transports: ['websocket'], auth: { token },
    reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000, timeout: 7000,
  });
  let stopped = false, offset = Infinity;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    socket.off();
    socket.disconnect();
  };
  const fail = (status, message) => {
    stop();
    onStatus(status, message);
  };
  const expired = () => fail('blocked', 'Sesi Smart Grid berakhir. Silakan masuk kembali.');
  socket.on('connect', () => {
    offset = Infinity;
    onStatus('connected', '');
  });
  socket.on('smartgrid:state', value => {
    if (stopped || !socket.connected) return;
    if (value?.schemaVersion !== 3 || !Number.isFinite(value.serverTime) || !value.grid ||
        value.distribution?.mode !== 'planning' || (value.grid.snapshot && !Array.isArray(value.grid.snapshot.sources))) {
      fail('unavailable', 'Data WebSocket tidak sesuai. Perbarui API dan website Smart Grid bersama.');
      return;
    }
    // Use the smallest clock offset seen on this connection so delayed frames
    // cannot refresh the age of an old packet when browser processing resumes.
    const arrived = now();
    offset = Math.min(offset, arrived - value.serverTime);
    onState(value, value.serverTime + offset);
  });
  socket.on('smartgrid:expired', expired);
  socket.on('disconnect', reason => {
    if (reason === 'io server disconnect') {
      fail('unavailable', 'Server menutup sambungan Smart Grid. Muat ulang halaman untuk terhubung kembali.');
    } else {
      onStatus('reconnecting', 'WebSocket terputus. Website mencoba menyambung kembali.');
    }
  });
  socket.on('connect_error', error => {
    if (error.data?.status === 401) return expired();
    if (error.data?.status === 403) return fail('blocked', 'Akun ini tidak memiliki akses Smart Grid.');
    if (!socket.active) return fail('unavailable', 'Server belum menerima koneksi WebSocket Smart Grid. Periksa versi API.');
    onStatus('reconnecting', 'WebSocket belum tersambung. Periksa alamat server dan dukungan WebSocket pada jaringan.');
  });
  onStatus('connecting', '');
  socket.connect();
  return stop;
}
