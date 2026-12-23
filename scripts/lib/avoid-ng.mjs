import { MARKET_IDS } from './markets.mjs';

export const BEST_PICK_MARKETS = [
  '1x2',
  'dc',
  'dnb',
  'ou15',
  'ou25',
  'ou35',
  'ht1x2',
  'htdc',
  'htou05',
  'htou15',
  'homeOu05',
  'homeOu15',
  'awayOu05',
  'awayOu15',
  'btts',
  'combo1x2Ou25',
  'comboDcOu15',
  'comboDcOu25',
  'combo1x2Btts',
  'comboOu25Btts',
  'comboDcBtts',
];

export function isNgPick(market) {
  if (!market?.pick) return false;
  const pick = String(market.pick);
  const label = String(market.label || '');
  if (market.market === 'btts' && pick === 'no') return true;
  if (/\bNG\b/i.test(label) || /BTTS No/i.test(label)) return true;
  if (String(market.market || '').includes('Btts') && /No$/i.test(pick)) return true;
  return false;
}

export function preferBttsDefault(market) {
  if (!market || market.market !== 'btts') return market;
  return market;
}

export function preferredBestMarket(match, { allowNg = false } = {}) {
  const markets = match?.markets || {};
  const top = match?.top?.market && markets[match.top.market] ? markets[match.top.market] : match?.top;
  if (allowNg) return top || null;
  if (top?.pick && !isNgPick(top)) return top;
  const ranked = BEST_PICK_MARKETS
    .map((marketId) => markets[marketId])
    .filter((market) => market?.pick && !isNgPick(market) && Number(market.sportyOdds) > 1)
    .sort(compareBest);
  if (ranked[0]) return ranked[0];
  const fallback = MARKET_IDS
    .map((marketId) => markets[marketId])
    .filter((market) => market?.pick && !isNgPick(market))
    .sort(compareBest);
  return fallback[0] || top || null;
}

export function applyPreferredTop(match) {
  const preferred = preferredBestMarket(match);
  if (!preferred?.pick) return match;
  if (match?.top?.market === preferred.market && match?.top?.pick === preferred.pick) return match;
  return {
    ...match,
    top: {
      ...(match.top || {}),
      ...preferred,
    },
  };
}

export function applyPreferredTops(matches) {
  return (matches || []).map((match) => applyPreferredTop(match));
}

export function filterNgCandidates(candidates, { allowNg = false } = {}) {
  const rows = candidates || [];
  if (allowNg) return rows;
  return rows.filter((row) => !isNgPick(row));
}

function compareBest(a, b) {
  return (b.sources || 0) - (a.sources || 0)
    || (b.agreement || 0) - (a.agreement || 0)
    || (b.valueEdge || -99) - (a.valueEdge || -99)
    || (b.blendedPick || 0) - (a.blendedPick || 0);
}
