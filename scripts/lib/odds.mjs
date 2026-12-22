export function americanToDecimal(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

export function impliedFromDecimal(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || n <= 1) return null;
  return 1 / n;
}

export function normalizeProbs(probs) {
  const entries = Object.entries(probs || {}).filter(([, value]) => Number.isFinite(value) && value > 0);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  if (!total) return null;
  return Object.fromEntries(entries.map(([key, value]) => [key, value / total]));
}

export function impliedFromOdds(oddsMap) {
  const raw = {};
  for (const [key, odds] of Object.entries(oddsMap || {})) {
    const implied = impliedFromDecimal(odds);
    if (implied != null) raw[key] = implied;
  }
  return normalizeProbs(raw);
}

export function pickFromProbs(probs, labels) {
  if (!probs) return null;
  let best = null;
  for (const key of labels) {
    const value = probs[key];
    if (!Number.isFinite(value)) continue;
    if (!best || value > best.probability) best = { pick: key, probability: value };
  }
  return best;
}

export function pct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

export function round4(value) {
  return Number.isFinite(value) ? Math.round(value * 10000) / 10000 : null;
}
