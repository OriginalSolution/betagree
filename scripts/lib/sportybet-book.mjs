import { createHash } from 'node:crypto';
import { DEFAULT_HEADERS, mapPool, sleep } from './http.mjs';
import { MARKETS, MARKET_GROUPS, MARKET_IDS, bookingSelection } from './markets.mjs';
import { buildSlip, RISK_PROFILES } from './slip.mjs';
import { isLockCandidate } from './locks.mjs';
import { inStreakDateWindow, isEligibleStreak, streakFocus as streakDnaFocus } from './streak-dna.mjs';
import { isSrlMatch, rejectSrlLegs, rejectSrlMatches } from './srl.mjs';
import { isHighOddsTrap, isVerifiedHighOddsValue } from './high-odds-investigator.mjs';
import { bttsYesMarket, filterNgCandidates, isNgPick } from './avoid-ng.mjs';
import {
  allowsDisplayedPick,
  capMarketView,
  isConsensusPick,
  MAX_ODDS_CAP,
  preferredCappedMarket,
} from './standing-rules.mjs';
import {
  accraDateKey,
  filterByDayScope,
  isLiveBookableKickoff as isScopedLiveKickoff,
  scopedFeedLabel,
} from './day-scope.mjs';
import { buildConsensusTierCatalog } from './consensus-tiers.mjs';

export const BOOK_REGION = 'gh';
export const MAX_LEGS = 40;
export const MARKET_MAX_LEGS = 50;
export const STREAK_MAX_LEGS = 50;
export const SPORTY_SLIP_LIMIT = 50;
export const BOOK_CONCURRENCY = 2;
export const BOOK_SPACING_MS = 140;
export const BOOK_TIMEOUT_MS = 15000;
export const BOOKING_KICKOFF_BUFFER_MS = 5 * 60 * 1000;
export const BOOK_RETRY_ATTEMPTS = 4;
export const REJECTED_SELECTION_BIZ_CODES = new Set([19000, 19001, 19002, 19003, 19004]);

export const BOOK_VARIANTS = [
  { id: 'confidence', label: 'Confidence', sortLabel: 'Confidence' },
  { id: 'oddsAsc', label: 'Odds ↑', sortLabel: 'Odds Low → High' },
  { id: 'oddsDesc', label: 'Odds ↓', sortLabel: 'Odds High → Low' },
  { id: 'kickoff', label: 'Kickoff', sortLabel: 'Kickoff Time' },
  { id: 'safe', label: 'Safe', sortLabel: 'Safe' },
  { id: 'balanced', label: 'Balanced', sortLabel: 'Balanced' },
  { id: 'value', label: 'Value', sortLabel: 'Value' },
  { id: 'market', label: 'Market', sortLabel: 'Market' },
];

export const MARKET_FEED_LABELS = {
  '1x2': '1X2',
  dc: 'Double Chance',
  dnb: 'Draw No Bet',
  ou15: 'O/U 1.5',
  ou25: 'O/U 2.5',
  ou35: 'O/U 3.5',
  btts: 'BTTS',
  ht1x2: 'HT 1X2',
  htdc: 'HT Double Chance',
  htou05: 'HT O/U 0.5',
  htou15: 'HT O/U 1.5',
  homeOu05: 'Home O/U 0.5',
  homeOu15: 'Home O/U 1.5',
  awayOu05: 'Away O/U 0.5',
  awayOu15: 'Away O/U 1.5',
  combo1x2Btts: '1X2 + BTTS',
  comboOu25Btts: 'O/U 2.5 + BTTS',
  combo1x2Ou25: '1X2 + O/U 2.5',
  comboDcBtts: 'DC + BTTS',
  comboDcOu15: 'DC + O/U 1.5',
  comboDcOu25: 'DC + O/U 2.5',
};

const INDIVIDUAL_MARKET_FEEDS = MARKET_IDS.map((market) => ({
  id: `market-${market}`,
  label: MARKET_FEED_LABELS[market] || market,
  market,
  variants: true,
}));

const FEED_DEFS = [
  { id: 'locks', label: 'Top Consensus Locks' },
  { id: 'full', label: "Today's Full Consensus Feed", variants: true },
  { id: 'value', label: 'Value Edge' },
  { id: 'steam', label: 'Steam Confirmed' },
  ...INDIVIDUAL_MARKET_FEEDS,
  { id: 'market-ht', label: '1st Half', markets: MARKET_GROUPS.ht, variants: true },
  { id: 'market-team', label: 'Team Goals', markets: MARKET_GROUPS.team, variants: true },
  { id: 'market-combos', label: 'Combos', markets: MARKET_GROUPS.combos, variants: true },
  { id: 'streaks-today', label: "Today's Eligible Streaks", streakWindow: 'today', maxLegs: STREAK_MAX_LEGS },
  { id: 'streaks-tomorrow', label: "Tomorrow's Eligible Streaks", streakWindow: 'tomorrow', maxLegs: STREAK_MAX_LEGS },
  { id: 'streaks-long-week', label: 'Long Week Eligible Streaks', streakWindow: 'longWeek', maxLegs: STREAK_MAX_LEGS },
  { id: 'streaks', label: 'All Eligible Streaks', streakWindow: 'all', maxLegs: STREAK_MAX_LEGS },
  { id: 'acca-safe', label: RISK_PROFILES.safe.label, profile: 'safe' },
  { id: 'acca-balanced', label: RISK_PROFILES.balanced.label, profile: 'balanced' },
  { id: 'acca-upside', label: RISK_PROFILES.upside.label, profile: 'upside' },
  { id: 'betex', label: 'BetEX Picks', variants: true, pickKey: 'betexPick', maxLegs: MARKET_MAX_LEGS },
  { id: 'betex-slip', label: 'BetEX 8-leg slip', pickKey: 'betexPick', slipOnly: true, maxLegs: 8 },
  { id: 'betking', label: 'BetKing Picks', variants: true, pickKey: 'betkingPick', maxLegs: MARKET_MAX_LEGS },
];

export function isMarketFeed(def) {
  return Boolean(def?.variants || def?.id === 'full' || def?.market || def?.markets);
}

export function isPickFeed(def) {
  return Boolean(def?.pickKey);
}

export function isLiveBookableKickoff(kickoff, nowMs = Date.now(), bufferMs = BOOKING_KICKOFF_BUFFER_MS) {
  return isScopedLiveKickoff(kickoff, nowMs, bufferMs);
}

export function filterLiveBookableLegs(legs, { now = Date.now(), bufferMs = BOOKING_KICKOFF_BUFFER_MS } = {}) {
  return (legs || []).filter((leg) => isLiveBookableKickoff(leg?.kickoff, now, bufferMs));
}

export function isRejectedSelectionError(error) {
  const biz = Number(error?.payload?.bizCode ?? error?.bizCode);
  if (REJECTED_SELECTION_BIZ_CODES.has(biz)) return true;
  const message = String(error?.message || error || '');
  return /invalid event|no market|not available|unavailable|suspend|closed|expired|rejected|selection/i.test(message)
    && !/rate limited/i.test(message);
}

export function buildFeedCatalog(matches, { now = new Date(), dayScope = 'today' } = {}) {
  const today = accraDateKey(now);
  const eligible = rejectSrlMatches(matches);
  const live = eligible.filter((match) => isLiveBookableKickoff(match.kickoff, now.getTime()));
  const bookable = scopeCatalogMatches(live, dayScope, now);
  const date = catalogDateKey(dayScope, now);
  const catalog = {};
  for (const def of FEED_DEFS) {
    const label = scopedCatalogLabel(def, dayScope, date);
    if (isPickFeed(def) && def.variants) {
      const variants = {};
      for (const variant of BOOK_VARIANTS) {
        variants[variant.id] = {
          id: def.id,
          variant: variant.id,
          label,
          sortLabel: variant.sortLabel,
          maxLegs: def.maxLegs || MARKET_MAX_LEGS,
          dayScope,
          date,
          legs: selectPickVariantLegs(bookable, def, variant.id),
        };
      }
      catalog[def.id] = {
        id: def.id,
        label,
        maxLegs: def.maxLegs || MARKET_MAX_LEGS,
        dayScope,
        date,
        legs: variants.market.legs,
        variants,
      };
      continue;
    }
    if (isMarketFeed(def)) {
      const variants = {};
      for (const variant of BOOK_VARIANTS) {
        variants[variant.id] = {
          id: def.id,
          variant: variant.id,
          label,
          sortLabel: variant.sortLabel,
          maxLegs: MARKET_MAX_LEGS,
          dayScope,
          date,
          legs: selectMarketVariantLegs(bookable, def, variant.id, { today, now }),
        };
      }
      catalog[def.id] = {
        id: def.id,
        label,
        maxLegs: MARKET_MAX_LEGS,
        dayScope,
        date,
        legs: variants.market.legs,
        variants,
      };
      continue;
    }
    catalog[def.id] = {
      id: def.id,
      label,
      maxLegs: def.maxLegs || MAX_LEGS,
      dayScope,
      date,
      legs: selectFeedLegs(bookable, def, { today, now, dayScope }),
    };
  }
  return catalog;
}

function scopeCatalogMatches(matches, dayScope, now) {
  if (!dayScope || dayScope === 'all') return matches || [];
  if (dayScope === 'today' || dayScope === 'tomorrow' || dayScope === 'next3') {
    return filterByDayScope(matches, dayScope, now, { requireLive: false });
  }
  return matches || [];
}

function catalogDateKey(dayScope, now) {
  const today = accraDateKey(now);
  if (dayScope === 'tomorrow') return addUtcDay(today, 1);
  return today;
}

function addUtcDay(dateKey, days) {
  if (!dateKey) return null;
  return accraDateKey(new Date(Date.parse(`${dateKey}T00:00:00.000Z`) + days * 86400000));
}

function scopedCatalogLabel(def, dayScope, date) {
  if (String(def.id || '').startsWith('streaks')) return def.label;
  if (!dayScope || dayScope === 'all') return date ? `${def.label} · All dates` : def.label;
  return scopedFeedLabel(def.label, dayScope, date);
}

export function selectFeedLegs(matches, def, { today, now, dayScope } = {}) {
  const eligible = rejectSrlMatches(matches);
  const live = now
    ? eligible.filter((match) => isLiveBookableKickoff(match.kickoff, now.getTime()))
    : eligible;
  const scoped = dayScope ? scopeCatalogMatches(live, dayScope, now || new Date()) : live;
  if (isPickFeed(def)) {
    return selectPickVariantLegs(scoped, def, 'market').slice(0, def.maxLegs || MARKET_MAX_LEGS);
  }
  if (isMarketFeed(def)) {
    return selectMarketVariantLegs(scoped, def, 'market', { today, now });
  }
  if (def.profile) {
    const slip = buildSlip(scoped, { targetOdds: 5, profile: def.profile });
    return uniqueEventLegs(
      slip.legs.map((leg) => legFromSlip(scoped, leg)).filter((leg) => leg && Number(leg.odds) > 1 && !isSrlMatch(leg)),
    ).slice(0, MAX_LEGS);
  }

  const rows = [];
  const streakFeed = Boolean(def.streakWindow || String(def.id || '').startsWith('streaks'));
  const slate = streakFeed ? scoped : scopedSlate(scoped, today, dayScope);
  for (const match of slate) {
    if (isHighOddsTrap(match)) continue;
    if (def.id === 'locks') {
      if (!isLockCandidate(match, { today: slateDay(match, today), localDay })) continue;
      const focus = preferredCappedMarket(match) || match.top;
      const leg = legFromMarket(match, focus?.market, focus);
      if (leg) rows.push(leg);
      continue;
    }
    if (streakFeed) {
      if (!match.streaks?.length) continue;
      if (!isEligibleStreak(match)) continue;
      if (!inStreakDateWindow(match, def.streakWindow || 'all', now || new Date())) continue;
      const focus = capMarketView(match, streakFocus(match)) || preferredCappedMarket(match);
      if (isNgPick(focus) || !allowsDisplayedPick(focus) || !isConsensusPick(focus)) continue;
      const leg = legFromMarket(match, focus?.market, focus);
      if (leg && !isNgPick(leg)) rows.push({ ...leg, streakScore: match.streakScore || 0 });
      continue;
    }
    if (def.id === 'steam' && !match.steam?.confirmed) continue;

    const marketIds = def.market ? [def.market] : def.markets || null;
    const rawFocus = marketIds ? bestMarket(match, marketIds) : preferredCappedMarket(match) || match.top;
    const focus = capMarketView(match, rawFocus, { marketIds }) || preferredCappedMarket(match);
    if (!focus?.pick) continue;
    if ((focus.sources || 0) < 2 || !isConsensusPick(focus) || !allowsDisplayedPick(focus)) continue;
    if (def.id === 'value' && !((focus.valueEdge || 0) >= 0.01) && !isVerifiedHighOddsValue(match)) continue;
    if (isHighOddsTrap(match) || match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) continue;
    const leg = legFromMarket(match, focus.market, focus);
    if (leg) rows.push(leg);
  }

  if (streakFeed) {
    return uniqueEventLegs(rows)
      .sort((a, b) => (b.streakScore || 0) - (a.streakScore || 0) || (b.agreement || 0) - (a.agreement || 0) || a.kickoff.localeCompare(b.kickoff))
      .slice(0, def.maxLegs || STREAK_MAX_LEGS);
  }

  return uniqueEventLegs(rows)
    .sort((a, b) => (b.agreement || 0) - (a.agreement || 0) || (b.sources || 0) - (a.sources || 0) || a.kickoff.localeCompare(b.kickoff))
    .slice(0, MAX_LEGS);
}

function streakFocus(match) {
  return streakDnaFocus(match);
}

export function selectPickVariantLegs(matches, def, variant = 'market') {
  const pool = [];
  for (const match of matches || []) {
    if (isSrlMatch(match)) continue;
    if (def.slipOnly && !match.betexSlip) continue;
    if (isHighOddsTrap(match) || match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) continue;
    const rawPick = match?.[def.pickKey];
    const focus = capMarketView(match, rawPick ? {
      market: rawPick.market,
      pick: rawPick.pick,
      label: rawPick.label,
      sportyOdds: rawPick.odds,
      agreement: rawPick.agreement,
      sources: rawPick.sources,
      booking: rawPick.booking,
      oddsException: rawPick.oddsException || null,
    } : null) || preferredCappedMarket(match);
    if (!focus?.pick && !focus?.booking) continue;
    if (!allowsDisplayedPick(focus) || !isConsensusPick(focus)) continue;
    const market = focus.market && match.markets?.[focus.market] ? match.markets[focus.market] : null;
    const leg = market
      ? legFromMarket(match, focus.market, { ...market, pick: focus.pick || market.pick, label: focus.label || market.label, sportyOdds: focus.sportyOdds || focus.odds || market.sportyOdds, booking: focus.booking || market.booking, oddsException: focus.oddsException || market.oddsException || null })
      : (focus.booking ? {
          matchId: match.id,
          home: match.home,
          away: match.away,
          league: match.league,
          kickoff: match.kickoff,
          market: focus.market,
          pick: focus.pick,
          label: focus.label,
          odds: focus.odds,
          agreement: focus.agreement,
          sources: focus.sources,
          ...focus.booking,
        } : null);
    if (leg) pool.push(leg);
  }
  return selectMarketVariantLegsFromPool(pool, variant, def.maxLegs || MARKET_MAX_LEGS);
}

function selectMarketVariantLegsFromPool(pool, variant, cap) {
  const unique = uniqueEventLegs(pool);
  if (variant === 'oddsAsc') {
    return unique.filter((leg) => Number(leg.odds) >= 1.05)
      .sort((a, b) => (a.odds || 99) - (b.odds || 99) || a.kickoff.localeCompare(b.kickoff))
      .slice(0, cap);
  }
  if (variant === 'oddsDesc') {
    return unique.sort((a, b) => (b.odds || 0) - (a.odds || 0) || a.kickoff.localeCompare(b.kickoff)).slice(0, cap);
  }
  if (variant === 'kickoff') {
    return unique.sort((a, b) => a.kickoff.localeCompare(b.kickoff)).slice(0, cap);
  }
  if (variant === 'confidence' || variant === 'safe' || variant === 'balanced' || variant === 'value' || variant === 'market') {
    return unique.sort(compareConfidence).slice(0, cap);
  }
  return unique.slice(0, cap);
}

export function selectMarketVariantLegs(matches, def, variant = 'market', { today, now = new Date() } = {}) {
  const pool = collectMarketPool(matches, def, variant);
  const cap = MARKET_MAX_LEGS;
  const unique = uniqueEventLegs(pool);
  if (variant === 'oddsAsc') {
    const ranked = unique.filter((leg) => Number(leg.odds) >= 1.05)
      .sort((a, b) => (a.odds || 99) - (b.odds || 99) || a.kickoff.localeCompare(b.kickoff));
    return fillRanked(ranked, unique, (a, b) => (a.odds || 99) - (b.odds || 99) || a.kickoff.localeCompare(b.kickoff), cap);
  }
  if (variant === 'oddsDesc') {
    const ranked = unique.sort((a, b) => (b.odds || 0) - (a.odds || 0) || a.kickoff.localeCompare(b.kickoff));
    const capped = ranked.filter((leg) => Number(leg.odds) <= 15);
    const filled = capped.length >= cap ? capped : [...capped, ...ranked.filter((leg) => Number(leg.odds) > 15)];
    return filled.slice(0, cap);
  }
  if (variant === 'confidence') {
    const confirmed = unique.filter((leg) => !leg.downgraded);
    const multi = confirmed.filter((leg) => (leg.sources || 0) >= 2).sort(compareConfidence);
    const flagged = confirmed.filter((leg) => (leg.sources || 0) < 2).sort(compareConfidence);
    const preferred = [...multi, ...flagged];
    if (preferred.length >= cap) return preferred.slice(0, cap);
    const downgraded = unique.filter((leg) => leg.downgraded).sort(compareConfidence);
    return [...preferred, ...downgraded].slice(0, cap);
  }
  if (variant === 'kickoff') {
    return unique
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff) || compareConfidence(a, b))
      .slice(0, cap);
  }
  if (variant === 'safe') {
    const strict = unique.filter(isSafeLeg).sort(compareSafe);
    return fillRanked(strict, unique, compareSafe, cap);
  }
  if (variant === 'balanced') {
    const strict = unique.filter(isBalancedLeg).sort(compareBalanced);
    return fillRanked(strict, unique, compareBalanced, cap);
  }
  if (variant === 'value') {
    const strict = unique.filter(isValueLeg).sort(compareValue);
    return fillRanked(strict, unique, compareValue, cap);
  }

  const multi = unique.filter((leg) => (leg.sources || 0) >= 2);
  const ranked = (multi.length >= cap ? multi : [...multi, ...unique.filter((leg) => (leg.sources || 0) < 2)])
    .sort((a, b) => compareMarketQuality(a, b, { today, now }));
  return ranked.slice(0, cap);
}

export async function bookFeeds(matches, { region = BOOK_REGION, previous = null, now = new Date() } = {}) {
  const started = Date.now();
  const catalog = buildBookingCatalog(rejectSrlMatches(matches), { now });
  const jobs = flattenCatalogJobs(catalog);
  const uniqueJobs = [];
  const reuseByKey = new Map();
  for (const job of jobs) {
    const key = selectionKey(job.legs);
    if (!key) continue;
    if (!reuseByKey.has(key)) {
      reuseByKey.set(key, uniqueJobs.length);
      uniqueJobs.push(job);
    }
  }

  const bookedUnique = new Array(uniqueJobs.length);
  await mapPool(uniqueJobs, BOOK_CONCURRENCY, async (job, index) => {
    if (index) await sleep(BOOK_SPACING_MS);
    bookedUnique[index] = await bookFeed(job, {
      region,
      previous: previousBooked(previous, job),
    });
  });

  const bookedByKey = new Map();
  uniqueJobs.forEach((job, index) => {
    bookedByKey.set(selectionKey(job.legs), bookedUnique[index]);
  });

  const booked = {};
  for (const feed of Object.values(catalog)) {
    if (feed.variants) {
      const variants = {};
      for (const variant of BOOK_VARIANTS) {
        const job = feed.variants[variant.id];
        variants[variant.id] = decorateBooked(resolveBookedJob(job, bookedByKey, region), job);
      }
      booked[feed.id] = {
        ...variants.market,
        id: feed.id,
        label: feed.label,
        variants,
      };
      continue;
    }
    booked[feed.id] = decorateBooked(resolveBookedJob(feed, bookedByKey, region), feed);
  }

  const slips = flattenBooked(booked);
  const ok = slips.filter((row) => row?.code).length;
  console.log(`SportyBet booked ${ok}/${slips.length} slips in ${Date.now() - started}ms`);
  return booked;
}

export async function bookFeed(feed, { region = BOOK_REGION, previous = null, now = Date.now() } = {}) {
  const cap = Math.min(SPORTY_SLIP_LIMIT, feed.maxLegs || MAX_LEGS);
  const legs = uniqueEventLegs(
    filterLiveBookableLegs(
      rejectSrlLegs(feed.legs || []).filter((leg) => leg.eventId && leg.marketId && leg.outcomeId && !isSrlMatch(leg)),
      { now },
    ),
  ).slice(0, cap);
  if (!legs.length) {
    return emptyBooked(feed, region, 'No bookable SportyBet selections');
  }
  const selections = legs.map((leg) => ({
    eventId: leg.eventId,
    marketId: String(leg.marketId),
    specifier: leg.specifier ?? null,
    outcomeId: String(leg.outcomeId),
  }));
  if (previous?.code && sameSelections(previous.legs, legs) && filterLiveBookableLegs(previous.legs || [], { now }).length === (previous.legs || []).length) {
    return decorateBooked({ ...previous, reused: true, label: feed.label, id: feed.id, variant: feed.variant, sortLabel: feed.sortLabel }, { ...feed, legs });
  }
  try {
    const payload = await postShare(region, selections);
    const code = payload?.data?.shareCode;
    if (!code) throw new Error(payload?.message || 'SportyBet booking returned no share code');
    return decorateBooked({
      id: feed.id,
      variant: feed.variant,
      label: feed.label,
      sortLabel: feed.sortLabel,
      code,
      loadUrl: `https://www.sportybet.com/${region}/?shareCode=${code}`,
      region,
      legs,
      bookedAt: new Date().toISOString(),
    }, { ...feed, legs });
  } catch (error) {
    if (isRejectedSelectionError(error) && legs.length > 1) {
      const recovered = await recoverBookableLegs(legs, region, error);
      if (recovered.length && recovered.length < legs.length) {
        const trimmed = await bookFeed({ ...feed, legs: recovered }, { region, previous, now });
        if (trimmed?.code) return trimmed;
      }
    }
    console.warn(`SportyBet booking skipped for ${feed.id}${feed.variant ? `:${feed.variant}` : ''}: ${error.message}`);
    if (previous?.code && filterLiveBookableLegs(previous.legs || [], { now }).length) {
      return decorateBooked({ ...previous, stale: true, error: error.message }, { ...feed, legs: previous.legs || legs });
    }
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

async function recoverBookableLegs(legs, region, error) {
  const hinted = dropHintedRejectedLegs(legs, error);
  if (hinted.length && hinted.length < legs.length) {
    try {
      await postShare(region, hinted.map(toSelection));
      return hinted.slice(0, SPORTY_SLIP_LIMIT);
    } catch {
      // Fall through to binary pruning when the hint was incomplete.
    }
  }
  const kept = await collectBookableLegs(legs, region);
  return kept.slice(0, SPORTY_SLIP_LIMIT);
}

function dropHintedRejectedLegs(legs, error) {
  const payload = error?.payload || {};
  const rejected = new Set();
  const rows = [
    ...(Array.isArray(payload.invalidSelections) ? payload.invalidSelections : []),
    ...(Array.isArray(payload.data?.invalidSelections) ? payload.data.invalidSelections : []),
    ...(Array.isArray(payload.rejectedSelections) ? payload.rejectedSelections : []),
  ];
  for (const row of rows) {
    const eventId = row?.eventId || row?.event_id || row;
    if (eventId) rejected.add(String(eventId));
  }
  const message = String(error?.message || payload.message || '');
  for (const leg of legs) {
    if (leg.eventId && message.includes(String(leg.eventId))) rejected.add(String(leg.eventId));
  }
  if (!rejected.size) return legs;
  return legs.filter((leg) => !rejected.has(String(leg.eventId)));
}

async function collectBookableLegs(legs, region) {
  if (!legs.length) return [];
  try {
    await postShare(region, legs.map(toSelection));
    return legs;
  } catch (error) {
    if (!isRejectedSelectionError(error) || legs.length === 1) return [];
    const hinted = dropHintedRejectedLegs(legs, error);
    if (hinted.length && hinted.length < legs.length) {
      return collectBookableLegs(hinted, region);
    }
    const mid = Math.floor(legs.length / 2);
    const left = await collectBookableLegs(legs.slice(0, mid), region);
    const right = await collectBookableLegs(legs.slice(mid), region);
    return [...left, ...right];
  }
}

function toSelection(leg) {
  return {
    eventId: leg.eventId,
    marketId: String(leg.marketId),
    specifier: leg.specifier ?? null,
    outcomeId: String(leg.outcomeId),
  };
}

async function postShare(region, selections) {
  let lastError;
  for (let attempt = 1; attempt <= BOOK_RETRY_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`https://www.sportybet.com/api/${region}/orders/share`, {
        method: 'POST',
        headers: {
          ...DEFAULT_HEADERS,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selections }),
        signal: AbortSignal.timeout(BOOK_TIMEOUT_MS),
      });
      const payload = await response.json();
      const biz = Number(payload?.bizCode);
      if (biz === 19411) {
        throw Object.assign(new Error('SportyBet rate limited'), { rateLimited: true, payload });
      }
      if (biz && biz !== 10000) {
        const error = new Error(payload?.message || `bizCode ${payload?.bizCode}`);
        error.payload = payload;
        error.bizCode = biz;
        throw error;
      }
      if (!response.ok) {
        throw new Error(`SportyBet booking HTTP ${response.status}`);
      }
      return payload;
    } catch (error) {
      lastError = error;
      if (isRejectedSelectionError(error)) throw error;
      if (attempt < BOOK_RETRY_ATTEMPTS) {
        const parseFailed = /unexpected end of json|invalid json/i.test(error.message || '');
        const delay = error.rateLimited || parseFailed ? 1800 * (2 ** (attempt - 1)) : 700 * (2 ** (attempt - 1));
        await sleep(delay);
      }
    }
  }
  throw lastError || new Error('SportyBet booking failed');
}

function flattenCatalogJobs(catalog) {
  const jobs = [];
  for (const feed of Object.values(catalog)) {
    if (feed.variants) {
      for (const variant of BOOK_VARIANTS) jobs.push(feed.variants[variant.id]);
      continue;
    }
    jobs.push(feed);
  }
  return jobs;
}

function flattenBooked(booked) {
  const rows = [];
  for (const feed of Object.values(booked || {})) {
    if (feed?.variants) {
      for (const variant of BOOK_VARIANTS) rows.push(feed.variants[variant.id]);
      continue;
    }
    rows.push(feed);
  }
  return rows;
}

function resolveBookedJob(job, bookedByKey, region) {
  const key = selectionKey(job.legs);
  if (key && bookedByKey.has(key)) return bookedByKey.get(key);
  return emptyBooked(job, region, 'No bookable SportyBet selections');
}

function previousBooked(previous, job) {
  const row = previous?.[job.id];
  if (!row) return null;
  if (job.variant && row.variants?.[job.variant]) return row.variants[job.variant];
  if (!job.variant || job.variant === 'market') return row;
  return null;
}

function decorateBooked(booked, job) {
  const legs = job.legs || booked.legs || [];
  const odds = legs.map((leg) => Number(leg.odds)).filter((value) => Number.isFinite(value) && value > 1);
  const combinedOdds = legs.reduce((product, leg) => product * (Number(leg.odds) || 1), 1);
  const { variants, ...rest } = booked || {};
  return {
    ...rest,
    id: job.id || booked.id,
    variant: job.variant || booked.variant,
    label: job.label || booked.label,
    sortLabel: job.sortLabel || booked.sortLabel || null,
    legCount: legs.length,
    combinedOdds: legs.length ? Math.round(combinedOdds * 100) / 100 : null,
    totalOdds: legs.length ? Math.round(combinedOdds * 100) / 100 : null,
    oddsMin: odds.length ? Math.min(...odds) : null,
    oddsMax: odds.length ? Math.max(...odds) : null,
    dayScope: job.dayScope || booked.dayScope || null,
    date: job.date || booked.date || null,
    legs,
  };
}

function collectMarketPool(matches, def, variant) {
  const rows = [];
  for (const match of matches || []) {
    if (isSrlMatch(match)) continue;
    if (isHighOddsTrap(match) || match.squadVerdict?.excludeFromSlips || match.excludeFromSlips) continue;
    const candidates = filterNgCandidates(marketCandidates(match, def));
    const chosen = pickCandidate(candidates, variant);
    if (chosen) rows.push(chosen);
  }
  return rows;
}

function marketCandidates(match, def) {
  if (def.id === 'full') {
    const focus = preferredCappedMarket(match) || (match.top?.market && match.markets?.[match.top.market] ? match.markets[match.top.market] : match.top);
    const leg = legFromMarket(match, focus?.market || match.top?.market, focus);
    return leg ? [leg] : [];
  }
  const marketIds = def.market ? [def.market] : def.markets || [];
  return marketIds
    .map((marketId) => {
      const raw = marketId === 'btts' ? bttsYesMarket(match) : match.markets?.[marketId];
      const capped = capMarketView(match, raw, { marketIds: [marketId, ...relatedStepDown(marketId)] });
      return legFromMarket(match, capped?.market || marketId, capped);
    })
    .filter(Boolean);
}

function relatedStepDown(marketId) {
  if (marketId === '1x2' || marketId === 'dnb') return ['dc', 'dnb', 'homeOu05', 'awayOu05', 'ou15'];
  if (['ou25', 'ou35', 'btts', 'ou15'].includes(marketId)) return ['ou15', 'ou35', 'homeOu05', 'awayOu05', 'dc'];
  return ['dc', 'ou15', 'homeOu05', 'awayOu05'];
}

function pickCandidate(candidates, variant) {
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  if (variant === 'oddsAsc') {
    return [...candidates].sort((a, b) => (a.odds || 99) - (b.odds || 99) || compareConfidence(a, b))[0];
  }
  if (variant === 'oddsDesc') {
    return [...candidates].sort((a, b) => (b.odds || 0) - (a.odds || 0) || compareConfidence(a, b))[0];
  }
  if (variant === 'confidence') return [...candidates].sort(compareConfidence)[0];
  if (variant === 'safe') {
    const strict = candidates.filter(isSafeLeg);
    return [...(strict.length ? strict : candidates)].sort(compareSafe)[0];
  }
  if (variant === 'balanced') {
    const strict = candidates.filter(isBalancedLeg);
    return [...(strict.length ? strict : candidates)].sort(compareBalanced)[0];
  }
  if (variant === 'value') {
    const strict = candidates.filter(isValueLeg);
    return [...(strict.length ? strict : candidates)].sort(compareValue)[0];
  }
  return [...candidates].sort((a, b) => (b.sources || 0) - (a.sources || 0) || (b.agreement || 0) - (a.agreement || 0) || (b.blendedPick || 0) - (a.blendedPick || 0))[0];
}

function isSafeLeg(leg) {
  const odds = Number(leg.odds);
  return !leg.downgraded
    && !leg.trap
    && !leg.chaos
    && !leg.excludeFromLocks
    && (leg.sources || 0) >= 2
    && (leg.agreement || 0) >= 0.8
    && odds > 1
    && odds <= MAX_ODDS_CAP;
}

function isBalancedLeg(leg) {
  const odds = Number(leg.odds);
  return (leg.sources || 0) >= 2
    && (leg.agreement || 0) >= 0.65
    && odds >= 1.2
    && odds <= MAX_ODDS_CAP;
}

function isValueLeg(leg) {
  return ((leg.sources || 0) >= 2 && Number(leg.valueEdge) >= 0.01) || Boolean(leg.verifiedValue);
}

function compareSafe(a, b) {
  return (b.agreement || 0) - (a.agreement || 0)
    || (a.odds || 99) - (b.odds || 99)
    || (b.blendedPick || 0) - (a.blendedPick || 0)
    || compareConfidence(a, b);
}

function compareBalanced(a, b) {
  const aScore = (a.agreement || 0) * 100 + (a.sources || 0) + Math.max(a.valueEdge || 0, 0) * 40;
  const bScore = (b.agreement || 0) * 100 + (b.sources || 0) + Math.max(b.valueEdge || 0, 0) * 40;
  return bScore - aScore
    || Math.abs((a.odds || 1.8) - 1.8) - Math.abs((b.odds || 1.8) - 1.8)
    || a.kickoff.localeCompare(b.kickoff);
}

function compareValue(a, b) {
  return (b.valueEdge || -99) - (a.valueEdge || -99)
    || (b.agreement || 0) - (a.agreement || 0)
    || (b.sources || 0) - (a.sources || 0)
    || a.kickoff.localeCompare(b.kickoff);
}

function fillRanked(preferred, pool, compare, cap) {
  const rows = uniqueEventLegs(preferred);
  if (rows.length >= cap) return rows.slice(0, cap);
  const seen = new Set(rows.map((leg) => leg.eventId));
  const rest = uniqueEventLegs(pool).filter((leg) => !seen.has(leg.eventId)).sort(compare);
  return [...rows, ...rest].slice(0, cap);
}

function compareConfidence(a, b) {
  return (b.agreement || 0) - (a.agreement || 0)
    || (b.sources || 0) - (a.sources || 0)
    || (b.blendedPick || 0) - (a.blendedPick || 0)
    || a.kickoff.localeCompare(b.kickoff);
}

function compareMarketQuality(a, b, { today } = {}) {
  const aToday = today && localDay(new Date(a.kickoff)) === today ? 0 : 1;
  const bToday = today && localDay(new Date(b.kickoff)) === today ? 0 : 1;
  return aToday - bToday
    || a.kickoff.localeCompare(b.kickoff)
    || (b.agreement || 0) - (a.agreement || 0)
    || (b.sources || 0) - (a.sources || 0)
    || (b.blendedPick || 0) - (a.blendedPick || 0);
}

function uniqueEventLegs(legs) {
  const seen = new Set();
  const rows = [];
  for (const leg of legs || []) {
    const eventId = leg?.eventId;
    if (!eventId || seen.has(eventId)) continue;
    seen.add(eventId);
    rows.push(leg);
  }
  return rows;
}

function selectionKey(legs) {
  const rows = uniqueEventLegs((legs || []).filter((leg) => leg.eventId && leg.marketId && leg.outcomeId))
    .slice(0, SPORTY_SLIP_LIMIT);
  if (!rows.length) return '';
  const raw = rows.map((leg) => `${leg.eventId}:${leg.marketId}:${leg.specifier || ''}:${leg.outcomeId}`).join(';');
  return createHash('sha1').update(raw).digest('hex');
}

function bestMarket(match, marketIds) {
  const ranked = marketIds
    .map((marketId) => match.markets?.[marketId])
    .filter((market) => market?.pick)
    .sort((a, b) => (b.sources || 0) - (a.sources || 0) || (b.agreement || 0) - (a.agreement || 0) || (b.valueEdge || 0) - (a.valueEdge || 0));
  if (marketIds.length === 1 && marketIds[0] === 'btts') return bttsYesMarket(match);
  return filterNgCandidates(ranked)[0] || null;
}

function legFromMarket(match, marketId, market) {
  if (!marketId || !market?.pick) return null;
  const booking = market.booking || bookingSelection(match, marketId, market.pick);
  if (!booking) return null;
  const odds = Number(market.sportyOdds);
  const stored = match.selections?.[marketId]?.outcomes?.[market.pick];
  const live = match.selections
    ? Boolean(stored?.odds > 1)
    : Boolean(odds > 1);
  if (!live) return null;
  if (!isConsensusPick(market) || !allowsDisplayedPick({ ...market, sportyOdds: odds })) return null;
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
    oddsException: market.oddsException || null,
    consensus: `${market.agreeing || 0}/${market.sources || 0}`,
    agreeing: market.agreeing,
    agreement: market.agreement,
    sources: market.sources,
    blendedPick: market.blendedPick,
    valueEdge: market.valueEdge,
    downgraded: match.squadVerdict?.verdict === 'downgrade',
    trap: Boolean(match.trap?.alert),
    chaos: Boolean(match.chaos?.high),
    excludeFromLocks: Boolean(match.excludeFromLocks || match.squadVerdict?.excludeFromLocks || isHighOddsTrap(match)),
    verifiedValue: isVerifiedHighOddsValue(match),
    marketTrap: isHighOddsTrap(match),
    day: accraDateKey(match.kickoff),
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
    variant: feed.variant,
    label: feed.label,
    sortLabel: feed.sortLabel || null,
    code: null,
    loadUrl: null,
    region,
    legCount: 0,
    combinedOdds: null,
    totalOdds: null,
    oddsMin: null,
    oddsMax: null,
    legs: [],
    bookedAt: new Date().toISOString(),
    error,
    dayScope: feed.dayScope || null,
    date: feed.date || null,
  };
}

function localDay(date) {
  return accraDateKey(date);
}

function scopedSlate(matches, today, dayScope) {
  const rows = matches || [];
  if (!dayScope || dayScope === 'all') return rows;
  if (dayScope === 'today' || !dayScope) {
    return today ? rows.filter((match) => accraDateKey(match.kickoff) === today) : rows;
  }
  return rows;
}

function slateDay(match, today) {
  return today && accraDateKey(match.kickoff) === today ? today : accraDateKey(match.kickoff);
}

export function buildBookingCatalog(matches, { now = new Date() } = {}) {
  const todayCatalog = buildFeedCatalog(matches, { now, dayScope: 'today' });
  const tomorrowCatalog = buildFeedCatalog(matches, { now, dayScope: 'tomorrow' });
  const next3Catalog = buildFeedCatalog(matches, { now, dayScope: 'next3' });
  const allCatalog = buildFeedCatalog(matches, { now, dayScope: 'all' });
  const catalog = { ...todayCatalog };
  for (const [id, feed] of Object.entries(tomorrowCatalog)) {
    if (id.startsWith('streaks')) continue;
    catalog[`${id}-tomorrow`] = rekeyCatalogFeed(feed, `${id}-tomorrow`);
  }
  catalog['full-next3'] = rekeyCatalogFeed(next3Catalog.full, 'full-next3');
  catalog['full-all'] = rekeyCatalogFeed(allCatalog.full, 'full-all');
  Object.assign(catalog, buildConsensusTierCatalog(matches, { now, dayScope: 'today' }));
  Object.assign(catalog, buildConsensusTierCatalog(matches, { now, dayScope: 'tomorrow', idSuffix: '-tomorrow' }));
  Object.assign(catalog, buildMarketDayCatalog(matches, { now }));
  return catalog;
}

export function buildMarketDayCatalog(matches, { now = new Date() } = {}) {
  const today = accraDateKey(now);
  const tomorrow = addUtcDay(today, 1);
  const live = rejectSrlMatches(matches).filter((match) => isLiveBookableKickoff(match.kickoff, now.getTime()));
  const dates = [...new Set(live.map((match) => accraDateKey(match.kickoff)).filter(Boolean))].sort();
  const catalog = {};
  for (const date of dates) {
    if (date === today || date === tomorrow) continue;
    const dayMatches = live.filter((match) => accraDateKey(match.kickoff) === date);
    for (const def of FEED_DEFS.filter((row) => isMarketFeed(row))) {
      const id = `${def.id}-day-${date}`;
      catalog[id] = {
        id,
        label: `${def.label} · ${date}`,
        maxLegs: MARKET_MAX_LEGS,
        dayScope: 'all',
        date,
        legs: selectMarketVariantLegs(dayMatches, def, 'market', { today: date, now }).slice(0, MARKET_MAX_LEGS),
      };
    }
  }
  return catalog;
}

function rekeyCatalogFeed(feed, id) {
  if (!feed) return feed;
  const variants = feed.variants
    ? Object.fromEntries(Object.entries(feed.variants).map(([key, variant]) => [key, { ...variant, id }]))
    : undefined;
  return { ...feed, id, variants };
}

export { FEED_DEFS };
