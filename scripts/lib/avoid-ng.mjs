import { MARKET_IDS, bookingSelection } from './markets.mjs';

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

export function bttsYesMarket(match) {
  const market = match?.markets?.btts;
  if (!market) return null;
  if (market.pick === 'yes' && !isNgPick(market)) {
    const odds = Number(market.sportyOdds ?? match?.odds?.bttsYes);
    return {
      ...market,
      market: 'btts',
      pick: 'yes',
      label: 'BTTS Yes',
      sportyOdds: odds > 1 ? odds : market.sportyOdds,
      booking: market.booking || bookingSelection(match, 'btts', 'yes'),
    };
  }
  const odds = Number(match?.odds?.bttsYes ?? market.selections?.yes?.odds);
  const blendedYes = Number(market.blended?.yes ?? market.probs?.yes);
  const booking = bookingSelection(match, 'btts', 'yes') || (market.pick === 'yes' ? market.booking : null);
  if (!(odds > 1) && !booking) return null;
  return {
    ...market,
    market: 'btts',
    pick: 'yes',
    label: 'BTTS Yes',
    sportyOdds: odds > 1 ? odds : null,
    blendedPick: Number.isFinite(blendedYes) ? blendedYes : (market.pick === 'yes' ? market.blendedPick : null),
    booking,
  };
}

export function ggMarketView(match, market) {
  if (!market) return null;
  if (market.market === 'btts' || isNgPick(market) && market.market === 'btts') return bttsYesMarket(match);
  if (!isNgPick(market)) return market;
  if (String(market.market || '').includes('Btts')) {
    const yesPick = String(market.pick || '').replace(/No$/, 'Yes');
    const source = match?.markets?.[market.market];
    if (source?.pick && !isNgPick({ ...source, pick: yesPick, label: source.label })) {
      return { ...source, pick: yesPick, label: String(source.label || '').replace(/NG|BTTS No/gi, 'BTTS Yes') };
    }
  }
  return null;
}

export function preferredBestMarket(match) {
  const markets = match?.markets || {};
  const top = match?.top?.market && markets[match.top.market] ? markets[match.top.market] : match?.top;
  if (top?.pick && !isNgPick(top)) return top.market === 'btts' ? bttsYesMarket(match) || top : top;
  const ranked = BEST_PICK_MARKETS
    .map((marketId) => (marketId === 'btts' ? bttsYesMarket(match) : markets[marketId]))
    .filter((market) => market?.pick && !isNgPick(market) && Number(market.sportyOdds) > 1)
    .sort(compareBest);
  if (ranked[0]) return ranked[0];
  const fallback = MARKET_IDS
    .map((marketId) => (marketId === 'btts' ? bttsYesMarket(match) : markets[marketId]))
    .filter((market) => market?.pick && !isNgPick(market))
    .sort(compareBest);
  return fallback[0] || null;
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

export function filterNgCandidates(candidates) {
  return (candidates || []).filter((row) => !isNgPick(row));
}

function compareBest(a, b) {
  return (b.sources || 0) - (a.sources || 0)
    || (b.agreement || 0) - (a.agreement || 0)
    || (b.valueEdge || -99) - (a.valueEdge || -99)
    || (b.blendedPick || 0) - (a.blendedPick || 0);
}
