async function request(path, token, body, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 7000);
  try {
    const response = await fetch(`${import.meta.env.VITE_API_SERVER_HOST}/smartgrid/${path}`, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: controller.signal,
      headers: { Authorization: token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json) throw new Error(json?.message || 'Layanan Smart Grid tidak dapat diakses.');
    return json;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Permintaan melewati batas waktu atau dibatalkan.');
    if (error instanceof TypeError) throw new Error('Tidak dapat terhubung ke API Smart Grid. Periksa koneksi server.');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}
export const smartgridApi = {
  log: (token, params, signal) => request('log?'+params.toString(), token, undefined, signal),
  state: (token, signal) => request('state', token, undefined, signal),
  target: (token, voltage, signal) => request('target', token, { voltage }, signal),
  reset: (token, sourceId, signal) => request('reset', token, { sourceId }, signal),
};
