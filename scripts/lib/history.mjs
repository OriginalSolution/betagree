import { readFile } from 'node:fs/promises';
import { matchFixture } from './match.mjs';
import { brierScore, MARKET_KEYS, outcomeForMarket, pickWins } from './signals.mjs';
import { CORE_MARKETS } from './markets.mjs';

const LIVE_BASE = 'https://betagree.com/data';

export async function loadJsonState(localPath, remoteName) {
  try {
    return JSON.parse(await readFile(localPath, 'utf8'));
  } catch {
    // Fall through to the last published snapshot.
  }
  try {
    const response = await fetch(`${LIVE_BASE}/${remoteName}`, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export function emptyAccuracy() {
  return {
    updatedAt: null,
    status: 'tracking',
    gradedMatches: 0,
    sources: {},
    pending: [],
    gradedIds: [],
    recent: [],
  };
}

export function emptyOddsHistory() {
  return { updatedAt: null, matches: {} };
}

export function snapshotOdds(history, matches, fetchedAt) {
  const next = { updatedAt: fetchedAt, matches: { ...(history?.matches || {}) } };
  const attached = matches.map((match) => {
    const prior = next.matches[match.id];
    const openingOdds = prior?.openingOdds || match.odds || {};
    const previousOdds = prior?.odds || null;
    next.matches[match.id] = {
      openingOdds,
      previousOdds,
      odds: match.odds || {},
      oddsLive: match.oddsMeta?.live !== false && !match.oddsMeta?.carriedForward,
      oddsMeta: match.oddsMeta || null,
      firstSeenAt: prior?.firstSeenAt || fetchedAt,
      updatedAt: fetchedAt,
    };
    return {
      ...match,
      openingOdds,
      previousOdds,
    };
  });
  pruneOdds(next, matches);
  return { history: next, matches: attached };
}

export function pendingFromMatches(matches) {
  return (matches || []).map((match) => ({
    id: match.id,
    home: match.home,
    away: match.away,
    kickoff: match.kickoff,
    league: match.league,
    picks: collectPicks(match),
  })).filter((row) => row.picks.length);
}

export function mergePending(previousPending, currentPending, gradedIds) {
  const graded = new Set(gradedIds || []);
  const byId = new Map();
  for (const row of previousPending || []) {
    if (!graded.has(row.id)) byId.set(row.id, row);
  }
  for (const row of currentPending || []) {
    if (!graded.has(row.id)) byId.set(row.id, row);
  }
  const cutoff = Date.now() - 5 * 86400000;
  return [...byId.values()].filter((row) => Date.parse(row.kickoff) >= cutoff);
}

export function gradePending(accuracy, results) {
  const state = {
    ...emptyAccuracy(),
    ...accuracy,
    sources: { ...(accuracy?.sources || {}) },
    gradedIds: [...(accuracy?.gradedIds || [])],
    recent: [...(accuracy?.recent || [])],
  };
  const graded = new Set(state.gradedIds);
  const finished = results || [];
  const stillPending = [];

  for (const pending of state.pending || []) {
    if (graded.has(pending.id)) continue;
    const hit = matchFixture(pending, finished, { threshold: 0.74, windowHours: 3 });
    if (!hit) {
      stillPending.push(pending);
      continue;
    }
    const score = hit.candidate.score;
    const gradedPicks = [];
    for (const pick of pending.picks || []) {
      const outcome = outcomeForMarket(pick.market, score);
      const won = pickWins(pick.market, pick.pick, score);
      if (won == null) continue;
      const keys = MARKET_KEYS[pick.market] || [];
      const brier = outcome ? brierScore(pick.probs, outcome, keys) : null;
      applyGrade(state.sources, pick.source, pick.market, pending.league, won, brier);
      gradedPicks.push({ source: pick.source, market: pick.market, pick: pick.pick, outcome: outcome || (won ? pick.pick : 'miss'), won });
    }
    graded.add(pending.id);
    state.gradedIds.push(pending.id);
    state.gradedMatches = (state.gradedMatches || 0) + 1;
    state.recent.unshift({
      id: pending.id,
      home: pending.home,
      away: pending.away,
      league: pending.league,
      kickoff: pending.kickoff,
      score,
      source: hit.candidate.source || 'espn',
      picks: gradedPicks.length,
    });
  }

  state.pending = stillPending;
  state.recent = state.recent.slice(0, 80);
  state.gradedIds = state.gradedIds.slice(-2000);
  state.status = state.gradedMatches > 0 ? 'live' : 'tracking';
  state.updatedAt = new Date().toISOString();
  for (const source of Object.values(state.sources)) finalizeSource(source);
  return state;
}

export function publicAccuracy(accuracy, registry = []) {
  const sources = {};
  for (const adapter of registry) {
    const row = accuracy?.sources?.[adapter.id] || emptySource();
    sources[adapter.id] = {
      graded: row.graded || 0,
      wins: row.wins || 0,
      losses: row.losses || 0,
      hitRate: row.graded ? row.hitRate : null,
      brier: row.graded && row.brierCount ? row.brier : null,
      byMarket: row.byMarket || {},
      tracking: !(row.graded > 0),
      label: row.graded > 0 ? null : 'Tracking — awaiting finished results',
    };
  }
  return {
    updatedAt: accuracy?.updatedAt || null,
    status: accuracy?.gradedMatches > 0 ? 'live' : 'tracking',
    gradedMatches: accuracy?.gradedMatches || 0,
    sources,
    recent: accuracy?.recent || [],
  };
}

function collectPicks(match) {
  const picks = [];
  for (const marketId of CORE_MARKETS) {
    const market = match.markets?.[marketId];
    for (const row of market?.breakdown || []) {
      picks.push({
        source: row.source,
        market: marketId,
        pick: row.pick,
        probability: row.probability,
        probs: row.probs,
      });
    }
  }
  if (match.dcAlternative?.pick) {
    picks.push({
      source: 'betagree',
      market: 'dc',
      pick: match.dcAlternative.pick,
      probability: match.dcAlternative.fair,
      probs: null,
    });
  }
  return picks;
}

function applyGrade(sources, sourceId, marketId, league, won, brier) {
  if (!sources[sourceId]) sources[sourceId] = emptySource();
  const source = sources[sourceId];
  bump(source, won, brier);
  if (!source.byMarket[marketId]) source.byMarket[marketId] = emptyBucket();
  bump(source.byMarket[marketId], won, brier);
  const leagueKey = league || 'Football';
  if (!source.byLeague[leagueKey]) source.byLeague[leagueKey] = emptyBucket();
  bump(source.byLeague[leagueKey], won, brier);
}

function bump(bucket, won, brier) {
  bucket.graded += 1;
  if (won) bucket.wins += 1;
  else bucket.losses += 1;
  if (brier != null) {
    bucket.brierSum += brier;
    bucket.brierCount += 1;
  }
}

function finalizeSource(source) {
  source.hitRate = source.graded ? source.wins / source.graded : null;
  source.brier = source.brierCount ? source.brierSum / source.brierCount : null;
  for (const bucket of [...Object.values(source.byMarket || {}), ...Object.values(source.byLeague || {})]) {
    bucket.hitRate = bucket.graded ? bucket.wins / bucket.graded : null;
    bucket.brier = bucket.brierCount ? bucket.brierSum / bucket.brierCount : null;
  }
}

function emptySource() {
  return { ...emptyBucket(), byMarket: {}, byLeague: {} };
}

function emptyBucket() {
  return { graded: 0, wins: 0, losses: 0, hitRate: null, brier: null, brierSum: 0, brierCount: 0 };
}

function pruneOdds(history, matches) {
  const live = new Set(matches.map((match) => match.id));
  const cutoff = Date.now() - 2 * 86400000;
  for (const [id, row] of Object.entries(history.matches)) {
    if (live.has(id)) continue;
    if (Date.parse(row.updatedAt) < cutoff) delete history.matches[id];
  }
}
