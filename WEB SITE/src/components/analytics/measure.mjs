export function summarize(rows, now) {
  const last = rows[0], age = last ? Math.max(0, now - last.receivedAt) : Infinity;
  const points = rows.filter(r => r.receivedAt >= now-600000 && Number.isFinite(r.readings?.power)).reverse();
  const recent = points.filter(p => p.receivedAt >= now-60000);
  const continuous = recent.length >= 10 && recent.every((r,i) => !i || r.receivedAt-recent[i-1].receivedAt <= 11000);
  const result = { last, age, points, fresh: age <= 15000, estimate:null, alert:false };
  if (!continuous || !result.fresh || !Number.isFinite(last?.readings?.power)) return result;
  const values = recent.map(r => r.readings.power);
  result.estimate = values.reduce((a,b)=>a+b,0)/values.length;
  const prior = values.slice(0,-1);
  const mean = prior.reduce((a,b)=>a+b,0)/prior.length;
  const sd = Math.sqrt(prior.reduce((a,b)=>a+(b-mean)**2,0)/prior.length);
  result.alert = Math.abs(values.at(-1)-mean) > Math.max(3*sd,Math.abs(mean)*0.25,0.1);
  result.transition = values.slice(-3).some(v => (v === 0) !== (values.at(-1) === 0)) ||
    (values.at(-1) === 0 && values.some(v => v !== 0));
  if (result.alert || result.transition) result.estimate = null;
  return result;
}
