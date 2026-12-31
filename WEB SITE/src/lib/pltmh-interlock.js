// At most one turbine may be selected. Keep these keys independent of model order.
export const TURBINE_KEYS = Object.freeze(["pelton", "crossFlow", "kaplan", "francis"]);
export const NO_TURBINE_ON = Object.freeze(Object.fromEntries(TURBINE_KEYS.map((key) => [key, false])));

// Missing/invalid telemetry is unknown, never evidence that a valve is closed.
export function turbineFlag(value) {
  if (typeof value === "boolean") return value;
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number > 0 : null;
}

export const activeTurbineKeys = (state = {}) => TURBINE_KEYS.filter((key) => turbineFlag(state[key]) === true);

export function canToggleTurbine(state, key, { pending = false, known = true } = {}) {
  if (!TURBINE_KEYS.includes(key) || pending) return false;
  // A reported open valve can always be closed, including incomplete/conflicting
  // telemetry. Starting a different turbine requires all four known closed.
  return turbineFlag(state[key]) === true || (known && activeTurbineKeys(state).length === 0);
}

export function toggleSimulationTurbine(state, key) {
  if (!canToggleTurbine(state, key)) return state;
  return { ...state, [key]: turbineFlag(state[key]) !== true };
}

export function turbineRequestConfirmed(request, device) {
  if (!request || (request.sample && device.sample === request.sample)) return false;
  const states = device.turbineStates ?? (device.turbinesKnown ? device.turbines : {});
  return turbineFlag(states[request.key]) === request.expected;
}

// SOL_* writes the desired valve state. OFF must not resend ON=1.
export const turbineCommandValue = (enabled) => enabled ? "1" : "0";
