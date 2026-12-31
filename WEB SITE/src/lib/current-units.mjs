const plants = ["plts","pltb","pltmh"];
const storageKey = "sisgrid.rawCurrentUnits.v1";
export function unitFor(plant) {
  try { return JSON.parse(localStorage.getItem(storageKey))?.[plant] === "A" ? "A" : "mA"; }
  catch { return "mA"; }
}
export function saveUnits(units) {
  localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(plants.map(k=>[k,units[k]==="A"?"A":"mA"]))));
}
export const toMA = (value, unit) => Number.isFinite(value) ? value*(unit==="A"?1000:1) : null;
export function scaleReading(readings, unit) {
  const current=toMA(readings.current,unit);
  const power=current!==null && Number.isFinite(readings.voltage) ? readings.voltage*current/1000 : null;
  return {...readings, current, power};
}
