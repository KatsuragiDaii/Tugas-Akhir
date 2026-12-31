// Guide chapter 8, figures 7–10; ported from the supplied Virtual-Lab
// demonstrator. These constants describe synthetic examples, not device ratings.
export const PV_PREVIEW_SCENARIOS = Object.freeze({
  normal: Object.freeze({
    label: 'Penyinaran merata', voc: 22, isc: 6.8, temperature: 28, irradiance: 1000,
    title: 'Kurva acuan dengan satu puncak daya',
    explanation: 'Contoh kurva menunjukkan arus yang relatif stabil sebelum menurun mendekati tegangan rangkaian terbuka.',
    recommendation: 'Gunakan titik MPP sebagai acuan pengamatan',
    nextStep: 'Bandingkan Vmp dan Imp antarpercobaan pada irradiansi dan suhu yang tercatat.',
  }),
  shade: Object.freeze({
    label: 'Shading parsial', voc: 21.5, isc: 5.2, temperature: 28, irradiance: 650,
    title: 'Perubahan bentuk kurva pada skenario shading',
    explanation: 'Sebagian panel menerima lebih sedikit cahaya. Arus menurun bertahap dan daya puncak turun dibandingkan dengan penyinaran merata.',
    recommendation: 'Periksa keseragaman penyinaran panel',
    nextStep: 'Amati bagian yang tertutup. Bandingkan kedua puncak pada grafik P–V dengan puncak pada kondisi penyinaran merata.',
  }),
  hot: Object.freeze({
    label: 'Suhu panel tinggi', voc: 19.5, isc: 6.9, temperature: 55, irradiance: 1000,
    title: 'Tegangan MPP bergeser pada contoh suhu tinggi',
    explanation: 'Skenario memperlihatkan perubahan karakteristik tegangan saat suhu meningkat. Besarnya perubahan belum dikalibrasi terhadap panel aktual.',
    recommendation: 'Bandingkan kurva pada suhu panel lebih rendah',
    nextStep: 'Bandingkan Vmp pada suhu 28 °C dan 55 °C. Kedua skenario memakai irradiansi 1.000 W/m².',
  }),
});

const PV_PREVIEW_STEPS = 180;
export function syntheticPvCurve(key) {
  if (!Object.hasOwn(PV_PREVIEW_SCENARIOS, key)) throw new Error('Skenario kurva tidak dikenal.');
  const scenario = PV_PREVIEW_SCENARIOS[key];
  return Array.from({length: PV_PREVIEW_STEPS + 1}, (_, index) => {
    const ratio = index / PV_PREVIEW_STEPS;
    const voltage = scenario.voc * ratio;
    let current = scenario.isc * Math.max(0, 1 - ratio ** 10);
    if (key === 'shade') current *= 1 - 0.48 / (1 + Math.exp(-(ratio - 0.52) * 32));
    return {voltage, current, power: voltage * current};
  });
}

export function summarizeSyntheticCurve(points) {
  const peak = points.reduce((best, point) => point.power > best.power ? point : best);
  const voc = points.at(-1).voltage, isc = points[0].current;
  return {pmax: peak.power, vmp: peak.voltage, imp: peak.current, voc, isc,
    fillFactor: peak.power / (voc * isc) * 100};
}

export function previewPvScenario(key = 'normal') {
  const points = syntheticPvCurve(key), reference = syntheticPvCurve('normal');
  const metrics = summarizeSyntheticCurve(points), referenceMetrics = summarizeSyntheticCurve(reference);
  return {key, synthetic: true, modelTrained: false, scenario: PV_PREVIEW_SCENARIOS[key],
    points, reference, metrics, referenceMetrics,
    lossPercent: (1 - metrics.pmax / referenceMetrics.pmax) * 100};
}

export const PREVIEW_OBJECTIVES = Object.freeze({
  renewable: 'Prioritas energi terbarukan',
  reserve: 'Pertahankan cadangan baterai',
  balanced: 'Seimbangkan sumber',
});
export const OBJECTIVE_RULES = Object.freeze({
  renewable: 'Gunakan PLTS, lalu PLTMH dan PLTB. Baterai menutup sisa kebutuhan hingga batas suplainya.',
  reserve: 'Gunakan PLTMH, lalu PLTS dan PLTB. Simpan seluruh cadangan baterai meskipun ada kekurangan daya.',
  balanced: 'Gunakan persentase kapasitas yang sama pada ketiga pembangkit. Baterai menutup sisa kebutuhan hingga batas suplainya.',
});
export const PREVIEW_SOURCES = Object.freeze([
  Object.freeze({id: 'plts', label: 'PLTS', cap: 100, initial: 60, color: '#e7aa36'}),
  Object.freeze({id: 'pltb', label: 'PLTB', cap: 45, initial: 25, color: '#138e8c'}),
  Object.freeze({id: 'pltmh', label: 'PLTMH', cap: 80, initial: 45, color: '#527dcc'}),
  Object.freeze({id: 'battery', label: 'Baterai', cap: 40, initial: 40, color: '#a286cc'}),
]);
export const PREVIEW_BATTERY_SOC = 72;
const total = values => values.reduce((sum, watts) => sum + watts, 0);
const renewableCapacity = total(PREVIEW_SOURCES.slice(0, 3).map(source => source.cap));

// Illustrative dispatch with source caps. SOC is a scenario label; there is no
// battery energy/time model, charging calculation, or physical control command.
export function previewDispatch(demand = 180, objective = 'renewable') {
  if (typeof demand !== 'number' || !Number.isFinite(demand) || demand < 60 || demand > 280) {
    throw new Error('Kebutuhan beban harus 60–280 W.');
  }
  if (!Object.hasOwn(PREVIEW_OBJECTIVES, objective)) throw new Error('Tujuan optimasi tidak dikenal.');
  const caps = PREVIEW_SOURCES.map(source => source.cap);
  let remainder = demand;
  const baseline = PREVIEW_SOURCES.map(source => {
    const value = Math.min(source.initial, source.cap, remainder);
    remainder -= value;
    return value;
  });
  const proposal = [0, 0, 0, 0];
  let remaining = demand;
  if (objective === 'balanced') {
    const ratio = Math.min(demand / renewableCapacity, 1);
    for (let i = 0; i < 3; i++) proposal[i] = caps[i] * ratio;
    remaining = Math.max(0, demand - renewableCapacity);
  } else {
    const order = objective === 'reserve' ? [2, 0, 1] : [0, 2, 1];
    for (const i of order) {
      proposal[i] = Math.min(caps[i], remaining);
      remaining -= proposal[i];
    }
  }
  proposal[3] = objective === 'reserve' ? 0 : Math.min(caps[3], remaining);
  const deficit = remaining - proposal[3];
  const supplied = demand - deficit, baselineSupplied = total(baseline);
  return {
    synthetic: true, planningOnly: true, modelTrained: false, demand, objective,
    objectiveLabel: PREVIEW_OBJECTIVES[objective], rule: OBJECTIVE_RULES[objective],
    soc: PREVIEW_BATTERY_SOC, supplied, deficit, baselineSupplied, baselineDeficit: demand - baselineSupplied,
    renewableShare: (supplied - proposal[3]) / supplied * 100,
    sources: PREVIEW_SOURCES.map((source, i) => ({...source, baseline: baseline[i], proposal: proposal[i],
      direction: proposal[i] > baseline[i] + 0.05 ? 'Naikkan kontribusi'
        : proposal[i] < baseline[i] - 0.05 ? 'Kurangi kontribusi' : 'Pertahankan kontribusi'})),
  };
}
