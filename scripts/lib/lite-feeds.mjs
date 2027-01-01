import { isNgPick } from './avoid-ng.mjs';
import { isSrlMatch } from './srl.mjs';
import { MARKET_IDS } from './markets.mjs';
import { MARKET_FEED_LABELS } from './sportybet-book.mjs';
import { allowsDisplayedPick, FEED_RULES, isUndocumentedOverCap } from './standing-rules.mjs';
import { accraDateKey } from './day-scope.mjs';

export const FEEDS_LITE_MAX_BYTES = 250 * 1024;
export const HIGH_ODDS_INTEL_MAX_BYTES = 150 * 1024;
export const LITE_MODES = ['confidence', 'oddsAsc', 'oddsDesc', 'kickoff', 'safe', 'balanced', 'value', 'market'];

const VERDICT_LABELS = {
  trap: 'Market Trap',
  caution: 'High-Odds Caution',
  value: 'Verified Value',
};

export function buildLiteFeeds(consensus, { generatedAt = new Date().toISOString() } = {}) {
  const matches = (consensus?.matches || []).filter((match) => !isSrlMatch(match));
  const byId = new Map(matches.map((match) => [match.id, match]));
  const booked = consensus?.bookedFeeds || {};
  let caps = { full: 18, market: 10, pick: 12, streak: 12 };

  let feeds = assembleFeeds(consensus, booked, byId, generatedAt, caps);
  while (byteSize(feeds) > FEEDS_LITE_MAX_BYTES && (caps.full > 3 || caps.market > 2)) {
    caps = {
      full: Math.max(3, caps.full - 2),
      market: Math.max(2, caps.market - 1),
      pick: Math.max(3, caps.pick - 1),
      streak: Math.max(3, caps.streak - 1),
    };
    feeds = assembleFeeds(consensus, booked, byId, generatedAt, caps);
  }

  const intel = buildHighOddsIntel(matches, generatedAt);
  return { feeds, intel, caps };
}

export function buildHighOddsIntel(matches, generatedAt = new Date().toISOString()) {
  const items = [];
  for (const match of matches || []) {
    if (isSrlMatch(match)) continue;
    const investigation = match.marketInvestigation;
    if (!investigation?.triggered) continue;
    const focus = match.top || {};
    if (isNgPick(focus)) continue;
    if (isUndocumentedOverCap(focus) && !allowsDisplayedPick(focus)) continue;
    items.push({
      fixture: `${match.home} vs ${match.away}`,
      home: match.home,
      away: match.away,
      league: match.league || null,
      kickoff: match.kickoff || null,
      market: focus.market || null,
      pick: focus.label || focus.pick || null,
      odds: numberOrNull(focus.sportyOdds),
      verdict: VERDICT_LABELS[investigation.verdict] || investigation.verdict,
      summary: investigation.headline || investigation.oddsSummary || null,
      reasons: (investigation.reasons || []).slice(0, 4),
      signals: investigation.triggerReasons || investigation.sourcesChecked || [],
    });
  }
  items.sort((a, b) => String(a.kickoff || '').localeCompare(String(b.kickoff || '')));
  let payload = {
    generatedAt,
    summary: {
      totalInvestigated: items.length,
      marketTrap: items.filter((row) => row.verdict === 'Market Trap').length,
      caution: items.filter((row) => row.verdict === 'High-Odds Caution').length,
      verifiedValue: items.filter((row) => row.verdict === 'Verified Value').length,
    },
    items,
  };
  while (byteSize(payload) > HIGH_ODDS_INTEL_MAX_BYTES && payload.items.length > 20) {
    payload = {
      ...payload,
      items: payload.items.slice(0, payload.items.length - 5),
    };
    payload.summary.totalInvestigated = payload.items.length;
    payload.summary.marketTrap = payload.items.filter((row) => row.verdict === 'Market Trap').length;
    payload.summary.caution = payload.items.filter((row) => row.verdict === 'High-Odds Caution').length;
    payload.summary.verifiedValue = payload.items.filter((row) => row.verdict === 'Verified Value').length;
  }
  return payload;
}

function assembleFeeds(consensus, booked, byId, generatedAt, caps) {
  const markets = {};
  for (const marketId of MARKET_IDS) {
    const feed = booked[`market-${marketId}`];
    markets[marketId] = {
      label: MARKET_FEED_LABELS[marketId] || marketId,
      modes: modeMap(feed, byId, caps.market),
    };
  }
  for (const group of ['ht', 'team', 'combos']) {
    const feed = booked[`market-${group}`];
    if (!feed) continue;
    markets[group] = {
      label: feed.label || group,
      modes: modeMap(feed, byId, caps.market),
    };
  }
  return {
    generatedAt,
    totalSources: consensus?.registeredSources || Object.keys(consensus?.sources || {}).length,
    liveSources: consensus?.liveSources || 0,
    totalMatches: (consensus?.matches || []).filter((match) => !isSrlMatch(match)).length,
    rules: { ...FEED_RULES },
    fullModes: modeMap(booked.full, byId, caps.full),
    markets,
    betex: {
      label: booked.betex?.label || 'BetEX Picks',
      modes: modeMap(booked.betex, byId, caps.pick),
      slip: modeEntry(booked['betex-slip'], byId, 8),
    },
    betking: {
      label: booked.betking?.label || 'BetKing Picks',
      modes: modeMap(booked.betking, byId, caps.pick),
    },
    streaks: {
      today: modeEntry(booked['streaks-today'], byId, caps.streak),
      longWeek: modeEntry(booked['streaks-long-week'], byId, caps.streak),
    },
  };
}

function modeMap(feed, byId, cap) {
  const modes = {};
  for (const mode of LITE_MODES) {
    const variant = feed?.variants?.[mode] || (mode === 'market' ? feed : null);
    modes[mode] = modeEntry(variant, byId, cap);
  }
  return modes;
}

function modeEntry(feed, byId, cap) {
  const legs = slimLegs(feed?.legs || [], byId, cap);
  const odds = legs.map((leg) => Number(leg.odds)).filter((value) => value > 1);
  const totalOdds = odds.length ? round2(odds.reduce((product, value) => product * value, 1)) : null;
  return {
    code: feed?.code || null,
    loadUrl: feed?.code ? (feed.loadUrl || `https://www.sportybet.com/gh/?shareCode=${feed.code}`) : null,
    legCount: legs.length,
    totalOdds,
    avgOdds: odds.length ? round2(odds.reduce((sum, value) => sum + value, 0) / odds.length) : null,
    dayScope: feed?.dayScope || 'today',
    date: feed?.date || null,
    legs,
  };
}

function slimLegs(legs, byId, cap) {
  const rows = [];
  for (const leg of legs || []) {
    if (rows.length >= cap) break;
    if (isSrlMatch(leg) || isNgPick(leg)) continue;
    if (!allowsDisplayedPick({ ...leg, sportyOdds: leg.odds, pick: leg.pick || leg.label })) continue;
    const match = byId.get(leg.matchId || leg.eventId) || null;
    if (match && isSrlMatch(match)) continue;
    const market = match?.markets?.[leg.market] || match?.top || null;
    const agreeCount = numberOrNull(leg.agreeing ?? market?.agreeing ?? match?.top?.agreeing);
    const totalSources = numberOrNull(leg.sources ?? market?.sources ?? match?.top?.sources);
    const verdict = match?.marketInvestigation?.triggered
      ? VERDICT_LABELS[match.marketInvestigation.verdict] || match.marketInvestigation.verdict
      : null;
    const row = {
      fixture: `${leg.home || match?.home || ''} vs ${leg.away || match?.away || ''}`.trim(),
      home: leg.home || match?.home || null,
      away: leg.away || match?.away || null,
      league: leg.league || match?.league || null,
      kickoff: leg.kickoff || match?.kickoff || null,
      day: leg.day || match?.day || accraDateKey(leg.kickoff || match?.kickoff) || null,
      market: leg.market || null,
      pick: leg.label || leg.pick || null,
      odds: numberOrNull(leg.odds),
      confidence: numberOrNull(leg.blendedPick ?? leg.agreement),
      agreeCount,
      totalSources,
    };
    if (verdict) row.verdict = verdict;
    const exception = leg.oddsException || match?.oddsException || match?.top?.oddsException || null;
    if (exception?.isException) row.oddsException = exception;
    rows.push(row);
  }
  return rows;
}

function byteSize(value) {
  return Buffer.byteLength(JSON.stringify(value));
}

function numberOrNull(value) {
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}
