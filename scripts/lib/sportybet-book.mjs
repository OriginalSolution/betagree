import { DEFAULT_HEADERS, mapPool, sleep } from './http.mjs';
import { MARKETS, MARKET_GROUPS, bookingSelection } from './markets.mjs';
import { buildSlip, RISK_PROFILES } from './slip.mjs';
import { isLockCandidate } from './locks.mjs';

export const BOOK_REGION = 'gh';
export const MAX_LEGS = 40;
export const BOOK_CONCURRENCY = 2;
export const BOOK_SPACING_MS = 700;
export const BOOK_TIMEOUT_MS = 15000;

const FEED_DEFS = [
  { id: 'locks', label: 'Top Consensus Locks' },
  { id: 'full', label: "Today's Full Consensus Feed" },
  { id: 'value', label: 'Value Edge' },
  { id: 'steam', label: 'Steam Confirmed' },
  { id: 'market-1x2', label: '1X2', market: '1x2' },
  { id: 'market-dc', label: 'Double Chance', market: 'dc' },
  { id: 'market-dnb', label: 'Draw No Bet', market: 'dnb' },
  { id: 'market-ou15', label: 'O/U 1.5', market: 'ou15' },
  { id: 'market-ou25', label: 'O/U 2.5', market: 'ou25' },
  { id: 'market-ou35', label: 'O/U 3.5', market: 'ou35' },
  { id: 'market-btts', label: 'BTTS', market: 'btts' },
  { id: 'market-ht', label: '1st Half', markets: MARKET_GROUPS.ht },
  { id: 'market-team', label: 'Team Goals', markets: MARKET_GROUPS.team },
  { id: 'market-combos', label: 'Combos', markets: MARKET_GROUPS.combos },
  { id: 'streaks', label: 'BetExplorer Streaks' },
  { id: 'acca-safe', label: RISK_PROFILES.safe.label, profile: 'safe' },
  { id: 'acca-balanced', label: RISK_PROFILES.balanced.label, profile: 'balanced' },
  { id: 'acca-upside', label: RISK_PROFILES.upside.label, profile: 'upside' },
];

export function buildFeedCatalog(matches, { now = new Date() } = {}) {
  const today = localDay(now);
  const upcoming = (matches || []).filter((match) => Date.parse(match.kickoff) > now.getTime() - 36e5);
  const catalog = {};
  for (const def of FEED_DEFS) {
    catalog[def.id] = {
      id: def.id,
      label: def.label,
      legs: selectFeedLegs(upcoming, def, { today, now }),
    };
  }
  return catalog;
}

export function selectFeedLegs(matches, def, { today } = {}) {
  if (def.profile) {
    const slip = buildSlip(matches, { targetOdds: 5, profile: def.profile });
    return slip.legs.map((leg) => legFromSlip(matches, leg)).filter((leg) => leg && Number(leg.odds) > 1).slice(0, MAX_LEGS);
  }

  const rows = [];
  const slate = def.id === 'streaks' ? (matches || []) : upcomingSlate(matches, today);
  for (const match of slate) {
    if (def.id === 'locks') {
      if (!isLockCandidate(match, { today: slateDay(match, today), localDay })) continue;
      const leg = legFromMarket(match, match.top?.market, match.top);
      if (leg) rows.push(leg);
      continue;
    }
    if (def.id === 'streaks') {
      if (!match.streaks?.length) continue;
      if (match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) continue;
      const focus = streakFocus(match);
      const leg = legFromMarket(match, focus?.market, focus);
      if (leg) rows.push({ ...leg, streakScore: match.streakScore || 0 });
      continue;
    }
    if (def.id === 'steam' && !match.steam?.confirmed) continue;
    if (def.id === 'full' && today && !inUpcomingWindow(match, today)) continue;

    const marketIds = def.market ? [def.market] : def.markets || null;
    const focus = marketIds ? bestMarket(match, marketIds) : match.top;
    if (!focus?.pick) continue;
    if ((focus.sources || 0) < 2) continue;
    if (def.id === 'value' && !((focus.valueEdge || 0) >= 0.01)) continue;
    if (def.id === 'full' && (focus.agreement || 0) < 0.65) continue;
    if (match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) continue;
    const leg = legFromMarket(match, focus.market, focus);
    if (leg) rows.push(leg);
  }

  if (def.id === 'streaks') {
    return rows
      .sort((a, b) => (b.streakScore || 0) - (a.streakScore || 0) || (b.agreement || 0) - (a.agreement || 0) || a.kickoff.localeCompare(b.kickoff))
      .slice(0, MAX_LEGS);
  }

  return rows
    .sort((a, b) => (b.agreement || 0) - (a.agreement || 0) || (b.sources || 0) - (a.sources || 0) || a.kickoff.localeCompare(b.kickoff))
    .slice(0, MAX_LEGS);
}

function streakFocus(match) {
  const pick = match.streakPick;
  if (pick?.market && pick?.pick) {
    const market = match.markets?.[pick.market] || {};
    const liveOdds = match.selections?.[pick.market]?.outcomes?.[pick.pick]?.odds;
    return {
      ...market,
      market: pick.market,
      pick: pick.pick,
      label: pick.label || market.label,
      sportyOdds: Number(liveOdds) > 1 ? Number(liveOdds) : (market.pick === pick.pick ? market.sportyOdds : null),
      booking: bookingSelection(match, pick.market, pick.pick),
    };
  }
  return match.top;
}

export async function bookFeeds(matches, { region = BOOK_REGION, previous = null } = {}) {
  const started = Date.now();
  const catalog = buildFeedCatalog(matches);
  const booked = {};
  const jobs = Object.values(catalog);
  await mapPool(jobs, BOOK_CONCURRENCY, async (feed, index) => {
    if (index) await sleep(BOOK_SPACING_MS);
    booked[feed.id] = await bookFeed(feed, { region, previous: previous?.[feed.id] || null });
  });
  const ok = Object.values(booked).filter((row) => row?.code).length;
  console.log(`SportyBet booked ${ok}/${jobs.length} feeds in ${Date.now() - started}ms`);
  return booked;
}

export async function bookFeed(feed, { region = BOOK_REGION, previous = null } = {}) {
  const legs = (feed.legs || []).filter((leg) => leg.eventId && leg.marketId && leg.outcomeId).slice(0, MAX_LEGS);
  if (!legs.length) {
    return emptyBooked(feed, region, 'No bookable SportyBet selections');
  }
  const selections = legs.map((leg) => ({
    eventId: leg.eventId,
    marketId: String(leg.marketId),
    specifier: leg.specifier ?? null,
    outcomeId: String(leg.outcomeId),
  }));
  if (previous?.code && sameSelections(previous.legs, legs)) {
    return { ...previous, reused: true, label: feed.label, id: feed.id };
  }
  try {
    const payload = await postShare(region, selections);
    const code = payload?.data?.shareCode;
    if (!code) throw new Error(payload?.message || 'SportyBet booking returned no share code');
    const combinedOdds = legs.reduce((product, leg) => product * (Number(leg.odds) || 1), 1);
    return {
      id: feed.id,
      label: feed.label,
      code,
      loadUrl: `https://www.sportybet.com/${region}/?shareCode=${code}`,
      region,
      legCount: legs.length,
      combinedOdds: Math.round(combinedOdds * 100) / 100,
      legs,
      bookedAt: new Date().toISOString(),
    };
  } catch (error) {
    if (/invalid event|no market/i.test(error.message) && legs.length > 1) {
      const trimmed = await bookFeed({ ...feed, legs: legs.slice(0, Math.max(1, Math.floor(legs.length / 2))) }, { region, previous });
      if (trimmed?.code) return trimmed;
    }
    console.warn(`SportyBet booking skipped for ${feed.id}: ${error.message}`);
    if (previous?.code) return { ...previous, stale: true, error: error.message };
    return emptyBooked(feed, region, error.message);
  }
}

export async function readShareCode(code, region = BOOK_REGION) {
  const response = await fetch(`https://www.sportybet.com/api/${region}/orders/share/${encodeURIComponent(code)}`, {
    headers: {
      ...DEFAULT_HEADERS,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(12000),
  });
  const payload = await response.json();
  return payload;
}

async function postShare(region, selections) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(`https://www.sportybet.com/api/${region}/orders/share`, {
        method: 'POST',
        headers: {
          ...DEFAULT_HEADERS,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selections }),
        signal: AbortSignal.timeout(12000),
      });
      const payload = await response.json();
      const biz = Number(payload?.bizCode);
      if (biz === 19411) {
        throw Object.assign(new Error('SportyBet rate limited'), { rateLimited: true });
      }
      if (biz && biz !== 10000) {
        const error = new Error(payload?.message || `bizCode ${payload?.bizCode}`);
        error.payload = payload;
        throw error;
      }
      return payload;
    } catch (error) {
      lastError = error;
      await sleep(error.rateLimited ? 1600 * attempt : 500 * attempt);
    }
  }
  throw lastError || new Error('SportyBet booking failed');
}

function bestMarket(match, marketIds) {
  return marketIds
    .map((marketId) => match.markets?.[marketId])
    .filter((market) => market?.pick)
    .sort((a, b) => (b.sources || 0) - (a.sources || 0) || (b.agreement || 0) - (a.agreement || 0) || (b.valueEdge || 0) - (a.valueEdge || 0))[0] || null;
}

function legFromMarket(match, marketId, market) {
  if (!marketId || !market?.pick) return null;
  const booking = market.booking || bookingSelection(match, marketId, market.pick);
  if (!booking) return null;
  const odds = Number(market.sportyOdds);
  const live = Boolean(match.selections?.[marketId]?.outcomes?.[market.pick]?.odds > 1 || odds > 1);
  if (!live) return null;
  return {
    matchId: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    market: marketId,
    pick: market.pick,
    label: market.label || MARKETS[marketId]?.labels?.[market.pick] || market.pick,
    odds: Number.isFinite(odds) && odds > 1 ? Math.round(odds * 100) / 100 : null,
    agreement: market.agreement,
    sources: market.sources,
    ...booking,
  };
}

function legFromSlip(matches, leg) {
  const match = (matches || []).find((row) => row.id === leg.matchId);
  if (!match) return null;
  const market = match.markets?.[leg.market];
  const booking = market?.booking || bookingSelection(match, leg.market, leg.pick)
    || (leg.market === 'dc' ? match.dcAlternative?.booking : null);
  if (!booking) return null;
  return {
    ...leg,
    ...booking,
  };
}

function sameSelections(previousLegs, legs) {
  if (!Array.isArray(previousLegs) || previousLegs.length !== legs.length) return false;
  return previousLegs.every((leg, index) => (
    leg.eventId === legs[index].eventId
    && String(leg.marketId) === String(legs[index].marketId)
    && String(leg.outcomeId) === String(legs[index].outcomeId)
    && String(leg.specifier || '') === String(legs[index].specifier || '')
  ));
}

function emptyBooked(feed, region, error) {
  return {
    id: feed.id,
    label: feed.label,
    code: null,
    loadUrl: null,
    region,
    legCount: 0,
    combinedOdds: null,
    legs: [],
    bookedAt: new Date().toISOString(),
    error,
  };
}

function localDay(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function upcomingSlate(matches, today) {
  const rows = matches || [];
  const todays = today ? rows.filter((match) => localDay(new Date(match.kickoff)) === today) : rows;
  return todays.length ? todays : rows.filter((match) => inUpcomingWindow(match, today));
}

function slateDay(match, today) {
  return today && localDay(new Date(match.kickoff)) === today ? today : localDay(new Date(match.kickoff));
}

function inUpcomingWindow(match, today) {
  if (!today) return true;
  const kickoff = new Date(match.kickoff);
  if (localDay(kickoff) === today) return true;
  return kickoff.getTime() <= Date.now() + 36e5 * 36;
}

export { FEED_DEFS };
