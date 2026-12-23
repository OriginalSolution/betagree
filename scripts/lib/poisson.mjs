import { MARKETS } from './markets.mjs';

const MAX_GOALS = 8;
const HT_SHARE = 0.45;

export function poissonPmf(k, lambda) {
  if (!Number.isFinite(k) || k < 0) return 0;
  if (!Number.isFinite(lambda) || lambda <= 0) return k === 0 ? 1 : 0;
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

export function pOverLine(lambda, line) {
  const maxUnder = Math.floor(line);
  let under = 0;
  for (let k = 0; k <= maxUnder; k++) under += poissonPmf(k, lambda);
  return clamp01(1 - under);
}

export function calibrateLambda(pOver25, fallback = 2.55) {
  const target = Number(pOver25);
  if (!Number.isFinite(target) || target <= 0.02 || target >= 0.98) return fallback;
  let lo = 0.25;
  let hi = 6.2;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (pOverLine(mid, 2.5) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function scoreGrid(lambdaHome, lambdaAway, max = MAX_GOALS) {
  const grid = [];
  let mass = 0;
  for (let home = 0; home <= max; home++) {
    grid[home] = [];
    for (let away = 0; away <= max; away++) {
      const p = poissonPmf(home, lambdaHome) * poissonPmf(away, lambdaAway);
      grid[home][away] = p;
      mass += p;
    }
  }
  if (mass > 0 && Math.abs(mass - 1) > 1e-9) {
    for (let home = 0; home <= max; home++) {
      for (let away = 0; away <= max; away++) grid[home][away] /= mass;
    }
  }
  return grid;
}

export function calibrateLambdas({
  pOver25 = null,
  pBtts = null,
  pHome = null,
  pAway = null,
  predictedScore = null,
  xgHome = null,
  xgAway = null,
} = {}) {
  if (Number(xgHome) > 0 && Number(xgAway) > 0) {
    return { lambdaHome: Number(xgHome), lambdaAway: Number(xgAway) };
  }
  const score = parseScore(predictedScore);
  const lambdaTotal = calibrateLambda(pOver25, score ? Math.max(1.4, score.home + score.away) : 2.55);
  let share = 0.52;
  if (Number.isFinite(pHome) && Number.isFinite(pAway) && pHome + pAway > 0) {
    share = 0.38 + 0.28 * (pHome / (pHome + pAway));
  }
  if (score) share = clamp(score.home / Math.max(0.4, score.home + score.away), 0.28, 0.72);
  if (Number.isFinite(pBtts)) {
    let bestShare = share;
    let bestErr = Infinity;
    for (let trial = 0.28; trial <= 0.72; trial += 0.02) {
      const lh = lambdaTotal * trial;
      const la = lambdaTotal * (1 - trial);
      const btts = (1 - Math.exp(-lh)) * (1 - Math.exp(-la));
      const err = Math.abs(btts - pBtts) + (Number.isFinite(pHome) ? 0.15 * Math.abs(trial - share) : 0);
      if (err < bestErr) {
        bestErr = err;
        bestShare = trial;
      }
    }
    share = bestShare;
  }
  return {
    lambdaHome: Math.max(0.18, lambdaTotal * share),
    lambdaAway: Math.max(0.18, lambdaTotal * (1 - share)),
  };
}

export function deriveMarketsFromInputs(input = {}) {
  const oneXtwo = normalizeTriple(input.oneXtwo);
  const pOver25 = num(input.pOver25);
  const pBtts = num(input.pBtts);
  const lambdas = calibrateLambdas({
    pOver25,
    pBtts,
    pHome: oneXtwo?.home ?? null,
    pAway: oneXtwo?.away ?? null,
    predictedScore: input.predictedScore || null,
    xgHome: input.xgHome,
    xgAway: input.xgAway,
  });
  const grid = scoreGrid(lambdas.lambdaHome, lambdas.lambdaAway);
  const htGrid = scoreGrid(lambdas.lambdaHome * HT_SHARE, lambdas.lambdaAway * HT_SHARE);
  const derived = {};

  if (oneXtwo) {
    derived.dc = overlappingDc(oneXtwo);
    derived.dnb = dnbFrom1x2(oneXtwo);
  } else {
    const poisson1x2 = resultProbs(grid);
    derived['1x2'] = marketFromProbs(poisson1x2);
    derived.dc = overlappingDc(poisson1x2);
    derived.dnb = dnbFrom1x2(poisson1x2);
  }

  derived.ou15 = twoWay(grid, (h, a) => h + a > 1.5);
  derived.ou25 = twoWay(grid, (h, a) => h + a > 2.5);
  derived.ou35 = twoWay(grid, (h, a) => h + a > 3.5);
  derived.btts = twoWay(grid, (h, a) => h > 0 && a > 0, 'yes', 'no');
  derived.homeOu05 = twoWay(grid, (h) => h > 0.5);
  derived.homeOu15 = twoWay(grid, (h) => h > 1.5);
  derived.awayOu05 = twoWay(grid, (_h, a) => a > 0.5);
  derived.awayOu15 = twoWay(grid, (_h, a) => a > 1.5);

  const ht1x2 = resultProbs(htGrid);
  derived.ht1x2 = marketFromProbs(ht1x2);
  derived.htdc = overlappingDc(ht1x2);
  derived.htou05 = twoWay(htGrid, (h, a) => h + a > 0.5);
  derived.htou15 = twoWay(htGrid, (h, a) => h + a > 1.5);

  derived.combo1x2Btts = comboMarket(grid, MARKETS.combo1x2Btts.keys, (h, a) => {
    const side = h > a ? 'home' : h < a ? 'away' : 'draw';
    return `${side}${h > 0 && a > 0 ? 'Yes' : 'No'}`;
  });
  derived.comboOu25Btts = comboMarket(grid, MARKETS.comboOu25Btts.keys, (h, a) => `${h + a > 2.5 ? 'over' : 'under'}${h > 0 && a > 0 ? 'Yes' : 'No'}`);
  derived.combo1x2Ou25 = comboMarket(grid, MARKETS.combo1x2Ou25.keys, (h, a) => {
    const side = h > a ? 'home' : h < a ? 'away' : 'draw';
    return `${side}${h + a > 2.5 ? 'Over' : 'Under'}`;
  });
  derived.comboDcBtts = overlappingCombo(grid, MARKETS.comboDcBtts.keys, (h, a) => {
    const btts = h > 0 && a > 0;
    const keys = [];
    if (h >= a) keys.push(btts ? 'hdYes' : 'hdNo');
    if (h !== a) keys.push(btts ? 'haYes' : 'haNo');
    if (a >= h) keys.push(btts ? 'daYes' : 'daNo');
    return keys;
  });
  derived.comboDcOu15 = dcOuCombo(grid, 1.5);
  derived.comboDcOu25 = dcOuCombo(grid, 2.5);

  for (const market of Object.values(derived)) {
    if (market) market.derived = true;
  }
  return { markets: derived, lambdas };
}

export function enrichSourceMarkets(source) {
  const markets = { ...(source?.markets || {}) };
  const oneXtwo = markets['1x2']?.probs || probsFromPick(markets['1x2'], ['home', 'draw', 'away']);
  const derived = deriveMarketsFromInputs({
    oneXtwo,
    pOver25: markets.ou25?.probs?.over ?? (markets.ou25?.pick === 'over' ? markets.ou25.probability : markets.ou25?.pick === 'under' ? 1 - (markets.ou25.probability || 0.58) : null),
    pBtts: markets.btts?.probs?.yes ?? (markets.btts?.pick === 'yes' ? markets.btts.probability : markets.btts?.pick === 'no' ? 1 - (markets.btts.probability || 0.58) : null),
    predictedScore: source?.predictedScore || markets['1x2']?.predictedScore || markets.ou25?.predictedScore || null,
    xgHome: source?.xgHome ?? source?.xg?.home,
    xgAway: source?.xgAway ?? source?.xg?.away,
  }).markets;

  if (oneXtwo && !markets.dc) markets.dc = derived.dc;
  if (oneXtwo && !markets.dnb) markets.dnb = derived.dnb;
  for (const [marketId, market] of Object.entries(derived)) {
    if (!markets[marketId] && market?.pick) markets[marketId] = market;
  }
  return { ...source, markets };
}

function dcOuCombo(grid, line) {
  const keys = line === 1.5 ? MARKETS.comboDcOu15.keys : MARKETS.comboDcOu25.keys;
  return overlappingCombo(grid, keys, (h, a) => {
    const ou = h + a > line ? 'Over' : 'Under';
    const hits = [];
    if (h >= a) hits.push(`hd${ou}`);
    if (h !== a) hits.push(`ha${ou}`);
    if (a >= h) hits.push(`da${ou}`);
    return hits;
  });
}

function overlappingCombo(grid, keys, keysFn) {
  const probs = Object.fromEntries(keys.map((key) => [key, 0]));
  walk(grid, (h, a, p) => {
    for (const key of keysFn(h, a)) {
      if (probs[key] != null) probs[key] += p;
    }
  });
  return marketFromProbs(probs);
}

function twoWay(grid, pred, overKey = 'over', underKey = 'under') {
  let over = 0;
  walk(grid, (h, a, p) => {
    if (pred(h, a)) over += p;
  });
  return marketFromProbs({ [overKey]: over, [underKey]: 1 - over });
}

function comboMarket(grid, keys, keyFn) {
  const probs = Object.fromEntries(keys.map((key) => [key, 0]));
  walk(grid, (h, a, p) => {
    const key = keyFn(h, a);
    if (probs[key] != null) probs[key] += p;
  });
  return marketFromProbs(probs);
}

function resultProbs(grid) {
  const probs = { home: 0, draw: 0, away: 0 };
  walk(grid, (h, a, p) => {
    if (h > a) probs.home += p;
    else if (h < a) probs.away += p;
    else probs.draw += p;
  });
  return probs;
}

function overlappingDc(oneXtwo) {
  const probs = {
    dc1x: oneXtwo.home + oneXtwo.draw,
    dc12: oneXtwo.home + oneXtwo.away,
    dcX2: oneXtwo.draw + oneXtwo.away,
  };
  const pick = Object.entries(probs).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs, derived: true };
}

function dnbFrom1x2(oneXtwo) {
  const denom = oneXtwo.home + oneXtwo.away;
  if (!denom) return null;
  const probs = { home: oneXtwo.home / denom, away: oneXtwo.away / denom };
  const pick = probs.home >= probs.away ? 'home' : 'away';
  return { pick, probability: probs[pick], probs, derived: true };
}

function marketFromProbs(probs) {
  const pick = Object.entries(probs).sort((a, b) => b[1] - a[1])[0];
  if (!pick) return null;
  return { pick: pick[0], probability: pick[1], probs };
}

function walk(grid, fn) {
  for (let home = 0; home < grid.length; home++) {
    for (let away = 0; away < grid[home].length; away++) fn(home, away, grid[home][away]);
  }
}

function normalizeTriple(probs) {
  if (!probs) return null;
  const home = num(probs.home);
  const draw = num(probs.draw);
  const away = num(probs.away);
  if (![home, draw, away].every(Number.isFinite)) return null;
  const sum = home + draw + away;
  if (!sum) return null;
  return { home: home / sum, draw: draw / sum, away: away / sum };
}

function probsFromPick(market, keys) {
  if (!market?.pick || !keys.includes(market.pick)) return null;
  const p = num(market.probability) ?? 0.58;
  const rest = Math.max(0, 1 - p) / Math.max(1, keys.length - 1);
  return Object.fromEntries(keys.map((key) => [key, key === market.pick ? p : rest]));
}

function parseScore(value) {
  const match = String(value || '').match(/(\d+)\s*[-:]\s*(\d+)/);
  if (!match) return null;
  return { home: Number(match[1]), away: Number(match[2]) };
}

function num(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
