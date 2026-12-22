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

/** Matches pricing_edge_v1.py: skip / flag matches whose 1X2 overround is above this. */
export const MAX_1X2_VIG_PCT = 9.5;
export const SHARP_1X2_VIG_PCT = 4.5;

function okOdds(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 1;
}

/**
 * 1X2 / two-way overround matching pricing_edge_v1.py:
 * vig_pct = (sum(1/odds) - 1) * 100, fair = (1/odds) / sum(1/odds).
 * Returns vigPct rounded to 2 decimals, or null when any price is missing.
 */
export function overround(prices) {
  const entries = Object.entries(prices || {});
  if (!entries.length) return { vigPct: null, fair: {} };
  const inv = {};
  for (const [key, odds] of entries) {
    if (!okOdds(odds)) return { vigPct: null, fair: {} };
    inv[key] = 1 / Number(odds);
  }
  const sum = Object.values(inv).reduce((total, value) => total + value, 0);
  if (!sum) return { vigPct: null, fair: {} };
  return {
    vigPct: Math.round((sum - 1) * 10000) / 100,
    fair: Object.fromEntries(Object.entries(inv).map(([key, value]) => [key, value / sum])),
  };
}

export function vig1x2(odds) {
  const home = odds?.homeWin ?? odds?.home ?? odds?.H;
  const draw = odds?.draw ?? odds?.D;
  const away = odds?.awayWin ?? odds?.away ?? odds?.A;
  const { vigPct, fair } = overround({ home, draw, away });
  const fair1x2 = vigPct == null ? null : {
    home: fair.home,
    draw: fair.draw,
    away: fair.away,
  };
  const fairDc = fair1x2
    ? {
        dc1x: fair1x2.home + fair1x2.draw,
        dcX2: fair1x2.draw + fair1x2.away,
        dc12: fair1x2.home + fair1x2.away,
      }
    : null;
  return {
    vigPct,
    highVig: vigPct != null && vigPct > MAX_1X2_VIG_PCT,
    sharp: vigPct != null && vigPct <= SHARP_1X2_VIG_PCT,
    fair: fair1x2,
    fairDc,
  };
}

export function dcOverround(odds) {
  const prices = {
    dc1x: odds?.dc1x,
    dc12: odds?.dc12,
    dcX2: odds?.dcX2,
  };
  if (![prices.dc1x, prices.dc12, prices.dcX2].every(okOdds)) return null;
  const sum = 1 / Number(prices.dc1x) + 1 / Number(prices.dc12) + 1 / Number(prices.dcX2);
  return Math.round((sum - 2) * 10000) / 100;
}

export function applyVigGate(match) {
  const vig = vig1x2(match?.odds || {});
  return {
    ...match,
    vig1x2Pct: vig.vigPct,
    highVig: vig.highVig,
    sharp1x2: vig.sharp,
    fair1x2: vig.fair,
    fairDc: vig.fairDc,
    dcVigPct: dcOverround(match?.odds || {}),
  };
}
