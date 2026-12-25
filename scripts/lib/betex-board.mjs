import { findMatchForLeg } from './pricing-edge.mjs';
import { isSrlMatch, rejectSrlLegs } from './srl.mjs';
import { bookingSelection } from './markets.mjs';
import { isNgPick } from './avoid-ng.mjs';
import { preferredCappedMarket } from './standing-rules.mjs';

const SELECTION_MAP = {
  1: { market: '1x2', pick: 'home' },
  X: { market: '1x2', pick: 'draw' },
  2: { market: '1x2', pick: 'away' },
  '1X': { market: 'dc', pick: 'dc1x' },
  12: { market: 'dc', pick: 'dc12' },
  X2: { market: 'dc', pick: 'dcX2' },
  'O2.5': { market: 'ou25', pick: 'over' },
  'U2.5': { market: 'ou25', pick: 'under' },
  GG: { market: 'btts', pick: 'yes' },
  NG: { market: 'btts', pick: 'no' },
};

export function mapBetexSelection(selection) {
  return SELECTION_MAP[String(selection || '').trim()] || null;
}

export function kickoffFromBetexLeg(leg, feedDate) {
  if (leg?.kickoff) return leg.kickoff;
  const day = feedDate || new Date().toISOString().slice(0, 10);
  const hm = String(leg?.kickoffGmt || '00:00').slice(0, 5);
  const iso = `${day}T${hm}:00.000Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

export function buildBetexBoard(feed, matches) {
  if (!feed) return [];
  const legs = rejectSrlLegs([...(feed.approved || []), ...(feed.pending || []), ...(feed.vetoed || [])]);
  const pivots = rejectSrlLegs(feed.pivots || []);
  const rows = [];
  const seen = new Set();
  for (const leg of legs) {
    const row = boardRow(leg, feed, matches, pivots);
    if (!row) continue;
    const key = `${row.eventId}|${row.selection}|${row.status}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row);
  }
  for (const pivot of pivots) {
    const row = boardRow({ ...pivot, status: pivot.status || 'APPROVED', cup: true }, feed, matches, pivots);
    if (!row) continue;
    const key = `${row.eventId}|${row.selection}|${row.status}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row);
  }
  return rows.sort((a, b) => String(a.kickoff || '').localeCompare(String(b.kickoff || '')));
}

export function attachBetexPicks(matches, board) {
  const approved = (board || []).filter((row) => row.status === 'APPROVED' && row.matchId);
  const byId = new Map();
  for (const row of approved) {
    if (!byId.has(row.matchId)) byId.set(row.matchId, row);
  }
  const slipIds = new Set(
    approved
      .filter((row) => row.onSlip)
      .map((row) => row.matchId),
  );
  return (matches || []).map((match) => {
    const row = byId.get(match.id);
    if (!row) return match;
    const ng = isNgPick({ market: row.market, pick: row.pick, label: row.selectionLabel || row.selection });
    const fallback = ng ? preferredCappedMarket(match) : null;
    return {
      ...match,
      betexPick: fallback?.pick ? {
        market: fallback.market,
        pick: fallback.pick,
        label: fallback.label,
        odds: fallback.sportyOdds,
        agreement: fallback.agreement,
        sources: fallback.sources,
        booking: fallback.booking,
      } : {
        market: row.market,
        pick: row.pick,
        label: row.selectionLabel,
        odds: row.sportyOdds ?? row.odds,
        agreement: row.agreement,
        sources: row.sources,
        booking: row.booking,
      },
      betexSlip: slipIds.has(match.id),
    };
  });
}

function boardRow(leg, feed, matches, pivots) {
  if (!leg || isSrlMatch(leg)) return null;
  const match = findMatchForLeg(matches || [], {
    ...leg,
    kickoff: kickoffFromBetexLeg(leg, feed.date),
  });
  if (match && isSrlMatch(match)) return null;
  const mapped = mapBetexSelection(leg.selection);
  const market = mapped && match?.markets?.[mapped.market] ? match.markets[mapped.market] : match?.top;
  const booking = leg.sporty?.eventId && leg.sporty?.marketId && leg.sporty?.outcomeId
    ? {
        eventId: leg.sporty.eventId,
        marketId: String(leg.sporty.marketId),
        specifier: leg.sporty.specifier ?? null,
        outcomeId: String(leg.sporty.outcomeId),
      }
    : (match && mapped ? bookingSelection(match, mapped.market, mapped.pick) : market?.booking || null);
  const pivot = (pivots || []).some((row) => row.eventId && row.eventId === leg.eventId)
    || (leg.rules || []).includes('RULE_CUP_ROTATION_GOALS')
    || (leg.tags || []).includes('RULE_CUP_ROTATION_GOALS');
  const onSlip = (feed.slip?.legs || []).some((row) => row.eventId === leg.eventId && row.selection === leg.selection);
  const fair = leg.fairImpliedProb;
  const modelProb = fair;
  const marketProb = leg.odds > 1 ? 1 / leg.odds : null;
  const edgePct = modelProb != null && marketProb != null
    ? Math.round((modelProb - marketProb) * 1000) / 10
    : null;
  return {
    eventId: leg.eventId,
    matchId: match?.id || null,
    home: match?.home || leg.home,
    away: match?.away || leg.away,
    league: match?.league || leg.league,
    kickoff: match?.kickoff || kickoffFromBetexLeg(leg, feed.date),
    kickoffGmt: leg.kickoffGmt,
    selection: leg.selection,
    selectionLabel: leg.selectionLabel || leg.selection,
    odds: leg.odds,
    sportyOdds: market?.sportyOdds ?? leg.odds,
    fairImpliedProb: fair,
    marketImpliedProb: marketProb,
    pricingEdgePct: edgePct,
    vig1x2Pct: leg.vig1x2Pct ?? match?.vig1x2Pct ?? null,
    rules: leg.rules || [],
    tags: leg.tags || [],
    details: leg.details || [],
    tier: leg.tier,
    status: leg.status || 'APPROVED',
    vetoReasons: leg.vetoReasons || [],
    boosters: leg.boosters || [],
    teamNewsNotes: leg.teamNewsNotes || null,
    cup: Boolean(leg.cup),
    cupRotation: Boolean(pivot),
    onSlip,
    market: mapped?.market || market?.market || null,
    pick: mapped?.pick || market?.pick || null,
    agreement: market?.agreement ?? match?.top?.agreement ?? null,
    sources: market?.sources ?? match?.top?.sources ?? 0,
    booking,
    formSummary: formSummary(match),
    ftsSummary: ftsSummary(match),
    newsSummary: match?.squadVerdict?.detail || null,
    dnaBadge: match?.squadVerdict?.badge || (match?.formDna?.available ? 'Form DNA' : null),
    pricingEdgeNote: match?.pricingEdge?.note || null,
    marketInvestigation: match?.marketInvestigation || null,
    matched: Boolean(match),
  };
}

function formSummary(match) {
  const home = match?.formDna?.home;
  const away = match?.formDna?.away;
  if (!home?.last5 && !away?.last5) return match?.squadVerdict?.formLine || null;
  return `${home?.last5 || '—'} vs ${away?.last5 || '—'}`;
}

function ftsSummary(match) {
  const home = match?.formDna?.home;
  const away = match?.formDna?.away;
  if (home?.ftsRate == null && away?.ftsRate == null) return null;
  const pct = (value) => (value == null ? '—' : `${Math.round(value * 100)}%`);
  return `FTS ${pct(home?.ftsRate)} vs ${pct(away?.ftsRate)}`;
}
