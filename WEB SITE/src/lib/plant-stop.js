export function level(raw, max) {
  if (typeof raw === "boolean") raw = Number(raw);
  if (typeof raw !== "number" && (typeof raw !== "string" || !raw.trim())) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

export async function stopPlant({ controls, read, fresh, send, progress, wait = () => new Promise(resolve => setTimeout(resolve, 150)), now = Date.now }) {
  const check = () => {
    if (!fresh()) throw Error("Data alat terputus atau terlambat.");
    return read();
  };
  const value = (control, sample) => {
    const n = level(control.get(sample), control.max);
    if (n === null || (control.integer && !Number.isInteger(n))) throw Error("Data " + control.name + " tidak valid.");
    return n;
  };
  const completed = [];
  function verify(sample) {
    for (const c of completed) {
      if (value(c, sample) !== 0) throw Error(c.name + " berubah saat reset.");
    }
  }
  for (const c of controls) {
    let remaining = c.down ? c.max : 1;
    while (true) {
      const before = check();
      verify(before);
      const start = value(c, before);
      if (!start) break;
      if (remaining-- <= 0) throw Error("Batas langkah " + c.name + " tercapai.");
      progress("Menunggu konfirmasi " + c.name + " · " + start + " → 0");
      const deadline = now() + 12000;
      const result = await send(c.tag, c.down ? "1" : "0");
      if (result?.state !== true) throw Error("Pengiriman " + c.name + " belum terkonfirmasi.");
      for (;;) {
        if (now() >= deadline) throw Error("Konfirmasi " + c.name + " belum diterima.");
        const next = check();
        verify(next);
        if (next !== before) {
          const current = value(c, next);
          if (current > start) throw Error(c.name + " meningkat saat reset.");
          if (current < start && (c.down || current === 0)) break;
        }
        await wait();
      }
    }
    completed.push(c);
  }
  verify(check());
}
