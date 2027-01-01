import { bookingSelection } from './markets.mjs';
import { isSrlMatch, rejectSrlMatches } from './srl.mjs';
import { isNgPick } from './avoid-ng.mjs';
import { isHighOddsTrap } from './high-odds-investigator.mjs';
import {
  allowsDisplayedPick,
  isConsensusPick,
  preferredCappedMarket,
} from './standing-rules.mjs';
import {
  accraDateKey,
  filterByDayScope,
  isLiveBookableKickoff,
  scopedFeedLabel,
} from './day-scope.mjs';

export const TIER_MIN_SOURCES = 3;
export const TIER_SLIP_LIMIT = 50;
export const CONSENSUS_TIERS = [
  { id: 100, min: 1, max: 1, label: '100%' },
  { id: 90, min: 0.9, max: 0.999999, label: '90%' },
  { id: 80, min: 0.8, max: 0.899999, label: '80%' },
  { id: 70, min: 0.7, max: 0.799999, label: '70%' },
  { id: 60, min: 0.6, max: 0.699999, label: '60%' },
];

export function agreementRatio(market) {
  const sources = Number(market?.sources || 0);
  const agreeing = Number(market?.agreeing);
  if (sources > 0 && Number.isFinite(agreeing) && agreeing >= 0) return agreeing / sources;
  const agreement = Number(market?.agreement);
  return Number.isFinite(agreement) ? agreement : 0;
}

export function tierForAgreement(ratio) {
  const value = Number(ratio);
  if (!Number.isFinite(value)) return null;
  for (const tier of CONSENSUS_TIERS) {
    if (value + 1e-12 >= tier.min && value <= tier.max + 1e-12) return tier.id;
  }
  return null;
}

export function sitesAgreeText(agreeing, sources) {
  const agree = Number(agreeing);
  const total = Number(sources);
  if (!Number.isFinite(agree) || !Number.isFinite(total) || total <= 0) return '—';
  return `${agree}/${total} sites`;
}

export function selectTierPick(match) {
  if (!match || isSrlMatch(match)) return null;
  if (isHighOddsTrap(match) || match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) return null;
  if (match.squadVerdict?.verdict === 'downgrade') return null;
  const focus = preferredCappedMarket(match);
  if (!focus?.pick || isNgPick(focus) || !isConsensusPick(focus) || !allowsDisplayedPick(focus)) return null;
  const sources = Number(focus.sources || 0);
  if (sources < TIER_MIN_SOURCES) return null;
  const agreeing = Number(focus.agreeing || 0);
  const ratio = agreementRatio(focus);
  const tier = tierForAgreement(ratio);
  if (!tier) return null;
  const booking = focus.booking || bookingSelection(match, focus.market, focus.pick);
  if (!booking?.eventId || !booking.marketId || !booking.outcomeId) return null;
  const odds = Number(focus.sportyOdds);
  if (!(odds > 1)) return null;
  return {
    matchId: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    day: accraDateKey(match.kickoff),
    market: focus.market,
    pick: focus.pick,
    label: focus.label || focus.pick,
    odds: Math.round(odds * 100) / 100,
    oddsException: focus.oddsException || null,
    agreeing,
    sources,
    agreement: ratio,
    blendedPick: focus.blendedPick ?? ratio,
    sitesAgree: sitesAgreeText(agreeing, sources),
    tier,
    ...booking,
  };
}

export function buildConsensusTiers(matches, { now = new Date(), dayScope = 'today' } = {}) {
  const live = rejectSrlMatches(matches).filter((match) => isLiveBookableKickoff(match.kickoff, now.getTime()));
  const scoped = dayScope === 'all' ? live : filterByDayScope(live, dayScope, now, { requireLive: false });
  const picks = [];
  const seen = new Set();
  for (const match of scoped) {
    const pick = selectTierPick(match);
    if (!pick || seen.has(pick.matchId)) continue;
    seen.add(pick.matchId);
    picks.push(pick);
  }
  picks.sort(compareTierConfidence);
  const tiers = CONSENSUS_TIERS.map((tier) => {
    const legs = picks.filter((pick) => pick.tier === tier.id);
    return {
      id: tier.id,
      label: tier.label,
      legs,
      chunks: chunkLegs(legs, TIER_SLIP_LIMIT),
      pickCount: legs.length,
      totalOdds: combinedOdds(legs),
    };
  }).filter((tier) => tier.pickCount > 0);
  const combinedLegs = [...picks].sort((a, b) => b.tier - a.tier || compareTierConfidence(a, b));
  return {
    dayScope,
    date: accraDateKey(now),
    minSources: TIER_MIN_SOURCES,
    tiers,
    combined: {
      id: 'combined',
      label: 'Combined',
      legs: combinedLegs,
      chunks: chunkLegs(combinedLegs, TIER_SLIP_LIMIT),
      pickCount: combinedLegs.length,
      totalOdds: combinedOdds(combinedLegs),
    },
  };
}

export function buildConsensusTierCatalog(matches, { now = new Date(), dayScope = 'today', idSuffix = '' } = {}) {
  const built = buildConsensusTiers(matches, { now, dayScope });
  const date = dayScope === 'tomorrow'
    ? accraDateKey(new Date(Date.parse(`${accraDateKey(now)}T00:00:00.000Z`) + 86400000))
    : accraDateKey(now);
  const catalog = {};
  for (const tier of built.tiers) {
    tier.chunks.forEach((legs, index) => {
      const id = tierFeedId(tier.id, index, idSuffix);
      catalog[id] = catalogFeed(id, scopedFeedLabel(`Consensus ${tier.label}`, dayScope, date), legs, {
        dayScope,
        date,
        tier: tier.id,
        chunk: index + 1,
        chunkCount: tier.chunks.length,
      });
    });
  }
  built.combined.chunks.forEach((legs, index) => {
    const id = combinedFeedId(index, idSuffix);
    catalog[id] = catalogFeed(id, scopedFeedLabel('Consensus combined', dayScope, date), legs, {
      dayScope,
      date,
      tier: 'combined',
      chunk: index + 1,
      chunkCount: built.combined.chunks.length,
    });
  });
  return catalog;
}

export function tierFeedId(tier, chunkIndex = 0, suffix = '') {
  const base = `consensus-tier-${tier}${chunkIndex ? `-${chunkIndex + 1}` : ''}`;
  return suffix ? `${base}${suffix}` : base;
}

export function combinedFeedId(chunkIndex = 0, suffix = '') {
  const base = `consensus-combined${chunkIndex ? `-${chunkIndex + 1}` : ''}`;
  return suffix ? `${base}${suffix}` : base;
}

export function chunkLegs(legs, size = TIER_SLIP_LIMIT) {
  const rows = legs || [];
  if (!rows.length) return [];
  const chunks = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

function catalogFeed(id, label, legs, extra) {
  return {
    id,
    label,
    maxLegs: TIER_SLIP_LIMIT,
    legs,
    ...extra,
  };
}

function compareTierConfidence(a, b) {
  return (b.agreement || 0) - (a.agreement || 0)
    || (b.sources || 0) - (a.sources || 0)
    || (b.blendedPick || 0) - (a.blendedPick || 0)
    || String(a.kickoff || '').localeCompare(String(b.kickoff || ''));
}

function combinedOdds(legs) {
  if (!legs.length) return null;
  return Math.round(legs.reduce((product, leg) => product * (Number(leg.odds) || 1), 1) * 100) / 100;
}
