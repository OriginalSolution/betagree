import type { MarketConsensus, MarketFilter, MarketId, MatchCard } from '../types';
import { FILTER_MARKETS, MARKET_LABELS } from './markets';
import { clock, hashColour, shortName } from './format';
import type { SlipLeg } from '../slip';
import { isSrlMatch } from '../../scripts/lib/srl';
import { bttsYesMarket, isNgPick } from '../../scripts/lib/avoid-ng';
import { allowsDisplayedPick, capMarketView, isConsensusPick, MAX_ODDS_CAP, preferredCappedMarket } from '../../scripts/lib/standing-rules';
import { sitesAgreeLabel } from './consensusDisplay';
import { isLiveBookableKickoff } from './dayScope';

export type ShootPool = 'safe' | 'balanced' | 'value';

export type ShootTarget = {
  id: string;
  matchId: string;
  pick: string;
  short: string;
  opponent: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  time: string;
  market: MarketId | string;
  marketLabel: string;
  label: string;
  odds: number;
  chance: number;
  need: number;
  edge: number;
  sitesFor: number;
  sitesTotal: number;
  agreement: number;
  colour: string;
  colour2: string;
  badge: string | null;
  investigationHeadline: string | null;
  investigationReasons: string[];
  investigationVerdict: 'trap' | 'caution' | 'value' | null;
  booking: SlipLeg['booking'];
  sitesAgree: string;
  oddsException?: MarketConsensus['oddsException'];
};

export function marketView(match: MatchCard, market: MarketFilter): MarketConsensus | null {
  if (market === 'all') {
    const capped = preferredCappedMarket(match);
    return capped && allowsDisplayedPick(capped) ? capped : null;
  }
  if (market === 'betmines') {
    const pick = match.betminesPick;
    const marketId = (pick?.market || null) as MarketId | null;
    if (marketId && pick?.pick) {
      const row = match.markets[marketId];
      if (row?.pick === pick.pick) return row;
    }
    return null;
  }
  const ids = FILTER_MARKETS[market] || [market as MarketId];
  const ranked = ids
    .map((id) => match.markets[id])
    .filter((row) => row?.pick)
    .sort((a, b) => (b.sources || 0) - (a.sources || 0) || (b.agreement || 0) - (a.agreement || 0));
  const raw = market === 'btts'
    ? bttsYesMarket(match)
    : (market === 'combos' || market === 'ht' || market === 'team')
      ? ranked.find((row) => !isNgPick(row)) || null
      : ranked[0] || match.markets[ids[0]] || null;
  if (!raw || isNgPick(raw)) return null;
  return capMarketView(match, raw, { marketIds: ids });
}

export function streakMarketView(match: MatchCard) {
  const pick = match.streakPick;
  if (pick?.market && match.markets[pick.market as MarketId]?.pick) {
    const market = match.markets[pick.market as MarketId];
    if (market.pick === pick.pick) return market;
    return { ...market, pick: pick.pick, label: pick.label || market.label };
  }
  return (match.top?.market && match.markets[match.top.market]) || match.top;
}

export function displayMarketLabel(market: MarketConsensus) {
  if (market.market === '1x2' || market.market === 'ht1x2') {
    if (market.pick === 'home') return market.market === 'ht1x2' ? 'HT Home Win' : 'Home Win';
    if (market.pick === 'away') return market.market === 'ht1x2' ? 'HT Away Win' : 'Away Win';
    return market.market === 'ht1x2' ? 'HT Draw' : 'Draw';
  }
  if (market.market === 'dc' || market.market === 'htdc') {
    if (market.pick === 'dc1x') return market.market === 'htdc' ? 'HT 1X' : '1X';
    if (market.pick === 'dc12') return market.market === 'htdc' ? 'HT 12' : '12';
    if (market.pick === 'dcX2') return market.market === 'htdc' ? 'HT X2' : 'X2';
  }
  return market.label || market.pick || 'Pick';
}

export function pickNames(match: MatchCard, market: MarketConsensus) {
  const label = displayMarketLabel(market);
  if (market.market === '1x2' || market.market === 'ht1x2' || market.market === 'dnb') {
    if (market.pick === 'home') return { pick: match.home, opponent: match.away, short: shortName(match.home) };
    if (market.pick === 'away') return { pick: match.away, opponent: match.home, short: shortName(match.away) };
    return { pick: 'Draw', opponent: `${shortName(match.home, 10)} v ${shortName(match.away, 10)}`, short: 'Draw' };
  }
  return {
    pick: label,
    opponent: `${match.home} vs ${match.away}`,
    short: shortName(match.home, 12),
  };
}

export function toTarget(match: MatchCard, market: MarketConsensus): ShootTarget | null {
  const odds = Number(market.sportyOdds);
  const chance = Number(market.blendedPick);
  if (!market.pick || !(odds > 1) || !(chance > 0)) return null;
  const names = pickNames(match, market);
  const chancePct = chance <= 1 ? chance * 100 : chance;
  const need = 100 / odds;
  return {
    id: `${match.id}:${market.market}:${market.pick}`,
    matchId: match.id,
    pick: names.pick,
    short: names.short,
    opponent: names.opponent,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    time: clock(match.kickoff),
    market: market.market,
    marketLabel: displayMarketLabel(market) || MARKET_LABELS[market.market] || market.market,
    label: displayMarketLabel(market) || names.pick,
    odds,
    chance: chancePct,
    need,
    edge: chancePct - need,
    sitesFor: market.agreeing || 0,
    sitesTotal: market.sources || 0,
    agreement: market.agreement || 0,
    colour: hashColour(match.home),
    colour2: hashColour(match.away),
    badge: match.marketInvestigation?.headline || match.squadVerdict?.badge || (match.formDna?.available ? 'Form DNA' : null),
    investigationHeadline: match.marketInvestigation?.triggered ? match.marketInvestigation.headline : null,
    investigationReasons: match.marketInvestigation?.reasons || [],
    investigationVerdict: match.marketInvestigation?.triggered ? match.marketInvestigation.verdict : null,
    booking: market.booking || match.markets[market.market]?.booking || null,
    sitesAgree: sitesAgreeLabel(market.agreeing, market.sources),
    oddsException: market.oddsException || match.oddsException || null,
  };
}

export function targetToLeg(target: ShootTarget): SlipLeg {
  return {
    id: target.id,
    matchId: target.matchId,
    home: target.home,
    away: target.away,
    league: target.league,
    kickoff: target.kickoff,
    pick: target.pick,
    opponent: target.opponent,
    market: String(target.market),
    marketLabel: target.marketLabel,
    label: target.label,
    odds: target.odds,
    chance: target.chance / 100,
    agreement: target.agreement,
    sources: target.sitesTotal,
    agreeing: target.sitesFor,
    booking: target.booking,
    badge: target.badge,
    oddsException: target.oddsException || null,
  };
}

export function matchToLeg(match: MatchCard, market: MarketConsensus): SlipLeg | null {
  const target = toTarget(match, market);
  return target ? targetToLeg(target) : null;
}

function upcoming(match: MatchCard, now = Date.now()) {
  return isLiveBookableKickoff(match.kickoff, now);
}

function usable(match: MatchCard, market: MarketConsensus | null) {
  return Boolean(market?.pick && Number(market.sportyOdds) > 1 && Number(market.blendedPick) > 0);
}

export function poolTargets(matches: MatchCard[], pool: ShootPool, market: MarketFilter, now = Date.now()): ShootTarget[] {
  const rows: ShootTarget[] = [];
  for (const match of matches) {
    if (isSrlMatch(match) || !upcoming(match, now)) continue;
    const focus = marketView(match, market);
    if (!usable(match, focus) || !focus) continue;
    if (!isConsensusPick(focus) || !allowsDisplayedPick(focus)) continue;
    const downgraded = match.squadVerdict?.verdict === 'downgrade';
    const sources = focus.sources || 0;
    const agreement = focus.agreement || 0;
    const odds = Number(focus.sportyOdds);
    const edge = focus.valueEdge;
    if (match.marketInvestigation?.verdict === 'trap') continue;
    if (pool === 'safe') {
      if (downgraded || sources < 2 || agreement < 0.8) continue;
      if (match.trap?.alert || match.chaos?.high || match.excludeFromLocks) continue;
    } else if (pool === 'balanced') {
      if (sources < 2 || agreement < 0.65) continue;
      if (!(odds >= 1.2 && (odds <= MAX_ODDS_CAP || focus.oddsException?.isException))) continue;
    } else if (pool === 'value') {
      const verifiedValue = match.marketInvestigation?.verdict === 'value';
      if (!verifiedValue && (sources < 2 || !(edge != null && edge >= 0.01))) continue;
    }
    const target = toTarget(match, focus);
    if (target) rows.push(target);
  }
  const score = (row: ShootTarget) => {
    if (pool === 'safe') return row.chance * 2 + row.sitesFor;
    if (pool === 'value') return (row.investigationVerdict === 'value' ? 40 : 0) + row.edge * 4 + row.sitesFor;
    return row.agreement * 100 + row.sitesFor + Math.max(row.edge, 0);
  };
  return rows.sort((a, b) => score(b) - score(a) || a.kickoff.localeCompare(b.kickoff));
}

export function sampleTargets(): ShootTarget[] {
  return [
    { id: 's1', matchId: 's1', pick: 'Aris', short: 'Aris', opponent: 'Niki Volou', home: 'Aris', away: 'Niki Volou', league: 'Sample', kickoff: '2026-12-23T08:00:00Z', time: '08:00', market: '1x2', marketLabel: 'Home Win', label: 'Home Win', odds: 1.11, chance: 75.6, need: 90.1, edge: -14.5, sitesFor: 6, sitesTotal: 6, agreement: 1, colour: '#F7C500', colour2: '#2458B5', badge: null, investigationHeadline: null, investigationReasons: [], investigationVerdict: null, booking: null, sitesAgree: '6 sites agree' },
    { id: 's2', matchId: 's2', pick: 'Persita DC', short: 'Persita', opponent: 'Madura United', home: 'Madura United', away: 'Persita', league: 'Sample', kickoff: '2026-12-23T08:30:00Z', time: '08:30', market: 'dc', marketLabel: 'X2', label: 'X2', odds: 1.35, chance: 67.9, need: 74.1, edge: -6.2, sitesFor: 7, sitesTotal: 8, agreement: 0.88, colour: '#6A2C91', colour2: '#D0202E', badge: null, investigationHeadline: null, investigationReasons: [], investigationVerdict: null, booking: null, sitesAgree: '7/8 sites agree' },
    { id: 's3', matchId: 's3', pick: 'Machida DC', short: 'Machida', opponent: 'Kashiwa Reysol', home: 'Machida Zelvia', away: 'Kashiwa Reysol', league: 'Sample', kickoff: '2026-12-23T09:30:00Z', time: '09:30', market: 'dc', marketLabel: '1X', label: '1X', odds: 1.32, chance: 73.1, need: 75.8, edge: -2.7, sitesFor: 9, sitesTotal: 9, agreement: 1, colour: '#1D3F9C', colour2: '#F9DC00', badge: null, investigationHeadline: null, investigationReasons: [], investigationVerdict: null, booking: null, sitesAgree: '9 sites agree' },
    { id: 's4', matchId: 's4', pick: 'Sanfrecce DC', short: 'Sanfrecce', opponent: 'Gamba Osaka', home: 'Sanfrecce Hiroshima', away: 'Gamba Osaka', league: 'Sample', kickoff: '2026-12-23T09:30:00Z', time: '09:30', market: 'dc', marketLabel: '1X', label: '1X', odds: 1.28, chance: 76.6, need: 78.1, edge: -1.5, sitesFor: 9, sitesTotal: 10, agreement: 0.9, colour: '#5B2A8C', colour2: '#1450A8', badge: null, investigationHeadline: null, investigationReasons: [], investigationVerdict: null, booking: null, sitesAgree: '9/10 sites agree' },
    { id: 's5', matchId: 's5', pick: 'Kashima DC', short: 'Kashima', opponent: 'Shimizu S-Pulse', home: 'Kashima Antlers', away: 'Shimizu S-Pulse', league: 'Sample', kickoff: '2026-12-23T10:00:00Z', time: '10:00', market: 'dc', marketLabel: '1X', label: '1X', odds: 1.3, chance: 76.5, need: 76.9, edge: -0.4, sitesFor: 14, sitesTotal: 15, agreement: 0.93, colour: '#B01235', colour2: '#F58220', badge: null, investigationHeadline: null, investigationReasons: [], investigationVerdict: null, booking: null, sitesAgree: '14/15 sites agree' },
  ];
}
