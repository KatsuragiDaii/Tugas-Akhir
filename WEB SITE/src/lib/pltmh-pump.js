export const PUMP_MAX_LEVEL = 10;

// SPEED is a pump level, not a scaled frequency register. Invalid/missing
// telemetry must not look like a stopped pump or enable a physical command.
export function pumpLevel(value) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const level = Number(value);
  return Number.isInteger(level) && level >= 0 && level <= PUMP_MAX_LEVEL ? level : null;
}

export function nextPumpLevel(value, direction) {
  const level = pumpLevel(value);
  if (level === null || ![-1, 1].includes(direction)) return null;
  return Math.max(0, Math.min(PUMP_MAX_LEVEL, level + direction));
}
