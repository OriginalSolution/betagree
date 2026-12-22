import { impliedFromDecimal, round4 } from './odds.mjs';

export const TIPSTER_CATEGORIES = new Set(['community', 'editorial']);
export const MODEL_CATEGORIES = new Set(['statistical model']);
export const TRAP_TIPSTER_SHARE = 0.65;
export const CHAOS_AGREEMENT_MAX = 0.67;
export const CHAOS_ENTROPY_MIN = 0.7;
export const STEAM_ODDS_DROP = 0.08;
export const STEAM_IMPLIED_SHIFT = 0.025;
export const AUTO_WEIGHT_MIN_GRADED = 15;
export const AUTO_WEIGHT_PRIOR_STRENGTH = 15;
export const AUTO_WEIGHT_PRIOR_HIT_RATE = 0.5;
export const TOP_MODEL_MIN_GRADED = 8;
export const TOP_MODEL_HIT_RATE = 0.55;

const MARKET_KEYS = {
  '1x2': ['home', 'draw', 'away'],
  ou25: ['over', 'under'],
  btts: ['yes', 'no'],
};

const ODDS_KEY = {
  '1x2': { home: 'homeWin', draw: 'draw', away: 'awayWin' },
  ou25: { over: 'over25', under: 'under25' },
  btts: { yes: 'bttsYes', no: 'bttsNo' },
};

export function sourceCategory(source, fallback = 'statistical model') {
  return source?.category || fallback;
}

export function isTipsterCategory(category) {
  return TIPSTER_CATEGORIES.has(category);
}

export function isModelCategory(category) {
  return MODEL_CATEGORIES.has(category);
}

export function majorityPick(rows, keys) {
  if (!rows.length) return null;
  const votes = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows) {
    if (votes[row.pick] != null) votes[row.pick] += 1;
  }
  const pick = keys.reduce((best, key) => (votes[key] > votes[best] ? key : best), keys[0]);
  const agreeing = votes[pick];
  return {
    pick,
    agreeing,
    sources: rows.length,
    share: agreeing / rows.length,
  };
}

export function collapseIndependentVotes(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const key = row.sisterGroup || `source:${row.source || row.name || Math.random()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map((members) => {
    if (members.length === 1) return members[0];
    const votes = {};
    for (const member of members) votes[member.pick] = (votes[member.pick] || 0) + 1;
    const pick = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
    return { ...members[0], pick, source: members.map((member) => member.source).join('+') };
  });
}

export function detectTrap(match, marketId = '1x2') {
  const keys = MARKET_KEYS[marketId] || MARKET_KEYS['1x2'];
  const market = match?.markets?.[marketId];
  const breakdown = collapseIndependentVotes(market?.breakdown || []);
  const tipsters = breakdown.filter((row) => isTipsterCategory(row.category));
  const models = breakdown.filter((row) => isModelCategory(row.category));
  const tipsterVote = majorityPick(tipsters, keys);
  const modelVote = majorityPick(models, keys);
  const oddsFavorite = favoriteFromImplied(match?.implied?.[marketId] || impliedMap(match?.odds, marketId));

  const empty = {
    alert: false,
    market: marketId,
    tipsterPick: tipsterVote?.pick || null,
    tipsterShare: round4(tipsterVote?.share ?? null),
    tipsterSources: tipsterVote?.sources || 0,
    modelPick: modelVote?.pick || null,
    modelShare: round4(modelVote?.share ?? null),
    modelSources: modelVote?.sources || 0,
    oddsFavorite,
    reason: null,
  };

  if (!tipsterVote || tipsterVote.sources < 2 || tipsterVote.share < TRAP_TIPSTER_SHARE) return empty;

  const modelDisagrees = Boolean(modelVote && modelVote.sources >= 2 && modelVote.pick !== tipsterVote.pick);
  const oddsDisagree = Boolean(oddsFavorite && oddsFavorite !== tipsterVote.pick);
  if (!modelDisagrees && !oddsDisagree) return empty;

  const reason = modelDisagrees && oddsDisagree
    ? 'Tipsters lean one way while models and SportyBet odds favor another outcome'
    : modelDisagrees
      ? 'Tipsters lean one way while statistical models favor another outcome'
      : 'Tipsters lean one way while SportyBet odds favor another outcome';

  return {
    ...empty,
    alert: true,
    reason,
  };
}

export function chaosScore(market) {
  const keys = MARKET_KEYS[market?.market] || [];
  const breakdown = collapseIndependentVotes(market?.breakdown || []);
  if (!market?.pick || breakdown.length < 2 || !keys.length) {
    return { score: null, entropy: null, high: false, split: false };
  }
  const counts = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of breakdown) {
    if (counts[row.pick] != null) counts[row.pick] += 1;
  }
  const total = breakdown.length;
  let entropy = 0;
  for (const key of keys) {
    const p = counts[key] / total;
    if (p > 0) entropy -= p * Math.log2(p);
  }
  const maxEntropy = Math.log2(keys.length);
  const normalized = maxEntropy ? entropy / maxEntropy : 0;
  const agreement = market.agreement ?? 0;
  const high = total >= 3 && (agreement <= CHAOS_AGREEMENT_MAX || normalized >= CHAOS_ENTROPY_MIN);
  return {
    score: round4(normalized),
    entropy: round4(entropy),
    high,
    split: agreement <= CHAOS_AGREEMENT_MAX,
    counts,
  };
}

export function detectSteam({ currentOdds, previousOdds, marketId, pick, sources }) {
  if (!pick || !marketId) {
    return { confirmed: false, status: 'unavailable', deltaOdds: null, impliedShift: null };
  }
  if (!previousOdds) {
    return { confirmed: false, status: 'collecting', deltaOdds: null, impliedShift: null };
  }
  const oddsKey = ODDS_KEY[marketId]?.[pick];
  const current = Number(currentOdds?.[oddsKey]);
  const previous = Number(previousOdds?.[oddsKey]);
  if (!Number.isFinite(current) || !Number.isFinite(previous) || current <= 1 || previous <= 1) {
    return { confirmed: false, status: 'unavailable', deltaOdds: null, impliedShift: null };
  }
  const deltaOdds = round4(current - previous);
  const currentImplied = impliedFromDecimal(current);
  const previousImplied = impliedFromDecimal(previous);
  const impliedShift = currentImplied != null && previousImplied != null ? round4(currentImplied - previousImplied) : null;
  const shortened = deltaOdds <= -STEAM_ODDS_DROP || (impliedShift != null && impliedShift >= STEAM_IMPLIED_SHIFT);
  const confirmed = Boolean(shortened && (sources || 0) >= 2 && deltaOdds < 0);
  return {
    confirmed,
    status: confirmed ? 'confirmed' : 'steady',
    deltaOdds,
    impliedShift,
    currentOdds: current,
    previousOdds: previous,
    pick,
    market: marketId,
  };
}

export function outcomeForMarket(marketId, score) {
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  if (marketId === '1x2') return home > away ? 'home' : home < away ? 'away' : 'draw';
  if (marketId === 'ou25') return home + away > 2.5 ? 'over' : 'under';
  if (marketId === 'btts') return home > 0 && away > 0 ? 'yes' : 'no';
  if (marketId === 'dc') return home > away ? 'dc1x' : home < away ? 'dcX2' : 'dc1x';
  return null;
}

export function pickWins(marketId, pick, score) {
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away) || !pick) return null;
  if (marketId === 'dc') {
    if (pick === 'dc1x' || pick === '1X' || pick === '1x') return home >= away;
    if (pick === 'dcX2' || pick === 'X2' || pick === 'x2') return away >= home;
    if (pick === 'dc12' || pick === '12') return home !== away;
    return null;
  }
  const outcome = outcomeForMarket(marketId, score);
  return outcome == null ? null : pick === outcome;
}

export function brierScore(probs, outcome, keys) {
  if (!probs || !outcome || !keys?.includes(outcome)) return null;
  let sum = 0;
  let seen = 0;
  for (const key of keys) {
    const p = Number(probs[key]);
    if (!Number.isFinite(p)) continue;
    const actual = key === outcome ? 1 : 0;
    sum += (p - actual) ** 2;
    seen += 1;
  }
  return seen ? sum : null;
}

export function autoWeight(baseWeight, stats, { minGraded = AUTO_WEIGHT_MIN_GRADED } = {}) {
  const base = Number(baseWeight) > 0 ? Number(baseWeight) : 1;
  if (!stats || !(stats.graded >= minGraded) || stats.hitRate == null) return round4(base);
  const wins = Number.isFinite(stats.wins) ? Number(stats.wins) : stats.hitRate * stats.graded;
  const posterior = (wins + AUTO_WEIGHT_PRIOR_HIT_RATE * AUTO_WEIGHT_PRIOR_STRENGTH)
    / (stats.graded + AUTO_WEIGHT_PRIOR_STRENGTH);
  let factor = 0.7 + posterior * 0.6;
  if (stats.brier != null) {
    if (stats.brier <= 0.22) factor *= 1.05;
    else if (stats.brier >= 0.35) factor *= 0.92;
  }
  const next = base * factor;
  return round4(Math.min(base * 1.45, Math.max(base * 0.6, next)));
}

export function isTopModel(stats, { minGraded = TOP_MODEL_MIN_GRADED, minHitRate = TOP_MODEL_HIT_RATE } = {}) {
  return Boolean(stats && stats.graded >= minGraded && stats.hitRate != null && stats.hitRate >= minHitRate);
}

export function applyMatchSignals(match, { previousOdds = null } = {}) {
  const trap = detectTrap(match, '1x2');
  const chaosMarket = match.top?.market && match.markets?.[match.top.market] ? match.markets[match.top.market] : match.markets?.['1x2'];
  const chaos = chaosScore(chaosMarket);
  const topMarket = match.top?.market;
  const topKeys = topMarket === 'ou25' ? ['over25', 'under25'] : topMarket === 'btts' ? ['bttsYes', 'bttsNo'] : ['homeWin', 'draw', 'awayWin'];
  const carriedTop = topKeys.some((key) => match.oddsSources?.[key] === 'carried-forward');
  const liveSportyTop = match.oddsMeta?.liveSporty !== false && topKeys.every((key) => !match.oddsSources?.[key] || match.oddsSources[key] === 'sportybet');
  const steam = !carriedTop && liveSportyTop
    ? detectSteam({
        currentOdds: match.odds,
        previousOdds,
        marketId: match.top?.market,
        pick: match.top?.pick,
        sources: match.top?.sources,
      })
    : {
        confirmed: false,
        status: carriedTop ? 'carried-forward' : 'unavailable',
        deltaOdds: null,
        impliedShift: null,
      };
  return {
    ...match,
    previousOdds: previousOdds || null,
    trap,
    chaos,
    steam,
  };
}

function favoriteFromImplied(implied) {
  if (!implied) return null;
  const entries = Object.entries(implied).filter(([, value]) => Number.isFinite(value));
  if (!entries.length) return null;
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

function impliedMap(odds, marketId) {
  if (!odds) return null;
  if (marketId === '1x2') {
    return {
      home: impliedFromDecimal(odds.homeWin),
      draw: impliedFromDecimal(odds.draw),
      away: impliedFromDecimal(odds.awayWin),
    };
  }
  if (marketId === 'ou25') {
    return { over: impliedFromDecimal(odds.over25), under: impliedFromDecimal(odds.under25) };
  }
  return { yes: impliedFromDecimal(odds.bttsYes), no: impliedFromDecimal(odds.bttsNo) };
}

export { MARKET_KEYS };
