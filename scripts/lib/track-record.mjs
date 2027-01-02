import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { matchFixture } from './match.mjs';
import { pickWins } from './markets.mjs';
import { isSrlMatch } from './srl.mjs';
import { autoWeight } from './signals.mjs';

const execFileAsync = promisify(execFile);

export const TRACK_RECORD_SCHEMA = 'betagree.track-record.v1';
export const CONSENSUS_SOURCE = 'betagree';
export const VERDICT_LABELS = {
  trap: 'Market Trap',
  caution: 'High-Odds Caution',
  value: 'Verified Value',
};

const MARKET_LABELS = {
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

export function emptyTrackRecord() {
  return {
    schema: TRACK_RECORD_SCHEMA,
    updatedAt: null,
    pendingCount: 0,
    settledCount: 0,
    pending: [],
    settled: [],
    kpis: emptyKpiSet(),
    sources: [],
    markets: [],
    verdicts: [],
    weights: {},
    scoreboard: { source: 'espn', finished: 0, verifiedAt: null },
  };
}

export function snapshotMatchPicks(match, { capturedAt = new Date().toISOString() } = {}) {
  if (!match || isSrlMatch(match)) return [];
  const rows = [];
  const investigation = match.marketInvestigation?.triggered ? match.marketInvestigation : null;
  const verdict = investigation?.verdict || null;
  const verdictLabel = verdict ? VERDICT_LABELS[verdict] || null : null;
  const top = match.top;
  if (top?.pick && top.market) {
    rows.push(pickRow({
      match,
      source: CONSENSUS_SOURCE,
      sourceName: 'BetAgree Consensus',
      market: top.market,
      pick: top.pick,
      label: top.label,
      odds: top.sportyOdds,
      probability: top.blendedPick,
      capturedAt,
      verdict,
      verdictLabel,
      investigationHeadline: investigation?.headline || null,
    }));
  }
  for (const [marketId, market] of Object.entries(match.markets || {})) {
    if (!['1x2', 'dc', 'ou25', 'btts'].includes(marketId) && marketId !== top?.market) continue;
    for (const row of market?.breakdown || []) {
      if (!row?.source || !row.pick) continue;
      rows.push(pickRow({
        match,
        source: row.source,
        sourceName: row.name || row.source,
        market: marketId,
        pick: row.pick,
        label: row.label,
        odds: market.sportyOdds && market.pick === row.pick ? market.sportyOdds : oddsForPick(match, marketId, row.pick),
        probability: row.probability,
        capturedAt,
        verdict: marketId === top?.market ? verdict : null,
        verdictLabel: marketId === top?.market ? verdictLabel : null,
        investigationHeadline: marketId === top?.market ? investigation?.headline || null : null,
      }));
    }
  }
  return rows.filter(Boolean);
}

export function snapshotMatches(matches, options) {
  const byId = new Map();
  for (const match of matches || []) {
    for (const row of snapshotMatchPicks(match, options)) byId.set(row.id, row);
  }
  return [...byId.values()];
}

export function snapshotAccuracyPending(pending, { capturedAt = new Date().toISOString() } = {}) {
  const rows = [];
  for (const match of pending || []) {
    if (isSrlMatch(match)) continue;
    for (const pick of match.picks || []) {
      if (!pick?.source || !pick.market || !pick.pick) continue;
      rows.push(pickRow({
        match,
        source: pick.source,
        sourceName: pick.source,
        market: pick.market,
        pick: pick.pick,
        label: pick.pick,
        odds: null,
        probability: pick.probability,
        capturedAt,
      }));
    }
  }
  return rows;
}

export function mergePendingPicks(previous, incoming, settledIds, now = new Date()) {
  const settled = new Set(settledIds || []);
  const byId = new Map();
  for (const row of previous || []) {
    if (!row?.id || settled.has(row.id) || isSrlMatch(row)) continue;
    byId.set(row.id, row);
  }
  for (const row of incoming || []) {
    if (!row?.id || settled.has(row.id) || isSrlMatch(row)) continue;
    const prior = byId.get(row.id);
    byId.set(row.id, prior ? { ...prior, ...row, odds: row.odds ?? prior.odds, capturedAt: prior.capturedAt || row.capturedAt } : row);
  }
  const cutoff = now.getTime() - 10 * 86400000;
  return [...byId.values()].filter((row) => {
    const kickoff = Date.parse(row.kickoff);
    return !Number.isFinite(kickoff) || kickoff >= cutoff;
  });
}

export function settlePendingPicks(pending, results, { settledAt = new Date().toISOString() } = {}) {
  const finished = results || [];
  const settled = [];
  const stillPending = [];
  for (const pick of pending || []) {
    if (isSrlMatch(pick)) continue;
    const hit = matchFixture(pick, finished, { threshold: 0.74, windowHours: 4 });
    if (!hit?.candidate?.score) {
      stillPending.push(pick);
      continue;
    }
    const graded = gradeSettledPick(pick, hit.candidate, settledAt);
    if (!graded) {
      stillPending.push(pick);
      continue;
    }
    settled.push(graded);
  }
  return { settled, pending: stillPending };
}

export function gradeSettledPick(pick, result, settledAt = new Date().toISOString()) {
  const score = result?.score;
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away) || home < 0 || away < 0) return null;
  const won = pickWins(pick.market, pick.pick, score);
  const outcome = won == null ? 'VOID' : won ? 'WON' : 'LOST';
  const odds = Number(pick.odds);
  const stake = 1;
  let profit = 0;
  if (outcome === 'WON' && odds > 1) profit = round2(odds - stake);
  else if (outcome === 'LOST') profit = -stake;
  return {
    ...pick,
    score: { home, away },
    finalScore: `${home}-${away}`,
    outcome,
    profit: outcome === 'VOID' || !(odds > 1) ? (outcome === 'LOST' ? -stake : 0) : profit,
    roiEligible: odds > 1 && outcome !== 'VOID',
    scoreSource: result.source || 'espn',
    scoreSourceId: result.id || null,
    settledAt,
    date: utcDate(pick.kickoff || settledAt),
  };
}

export function mergeSettled(previous, incoming) {
  const byKey = new Map();
  for (const row of [...(previous || []), ...(incoming || [])]) {
    if (!row?.id || isSrlMatch(row)) continue;
    if (Number(row?.score?.home) < 0 || Number(row?.score?.away) < 0) continue;
    const key = `${row.home}|${row.away}|${String(row.kickoff || '').slice(0, 13)}|${row.source}|${row.market}|${row.pick}`;
    byKey.set(key, row);
  }
  return [...byKey.values()].sort((a, b) => String(b.kickoff || '').localeCompare(String(a.kickoff || '')) || String(a.id).localeCompare(String(b.id)));
}

export function buildTrackRecord({
  previous = null,
  pendingIncoming = [],
  results = [],
  registry = [],
  baseWeights = {},
  scoreboard = null,
  now = new Date(),
} = {}) {
  const prior = previous && previous.schema === TRACK_RECORD_SCHEMA ? previous : emptyTrackRecord();
  const settledIds = [
    ...(prior.settledIds || []),
    ...(prior.settled || []).map((row) => row.id),
  ];
  const pending = mergePendingPicks(prior.pending, pendingIncoming, settledIds, now);
  const graded = settlePendingPicks(pending, results, { settledAt: now.toISOString() });
  const settled = mergeSettled(
    (prior.settled || []).filter((row) => Number(row?.score?.home) >= 0 && Number(row?.score?.away) >= 0),
    graded.settled,
  );
  if (isSlimTrackRecord(prior) && (prior.sources || []).length) {
    return buildTrackRecordFromSlimPrior({ prior, pending: graded.pending, newlySettled: graded.settled, settled, registry, baseWeights, scoreboard, now, results });
  }
  const consensus = settled.filter((row) => row.source === CONSENSUS_SOURCE);
  const sourceStats = summarizeSources(settled, registry, baseWeights);
  const weights = Object.fromEntries(sourceStats.map((row) => [row.id, row.weight]));
  return {
    schema: TRACK_RECORD_SCHEMA,
    updatedAt: now.toISOString(),
    pendingCount: graded.pending.length,
    settledCount: settled.length,
    pending: graded.pending,
    settled,
    settledIds: [...new Set([...settledIds, ...settled.map((row) => row.id)])],
    kpis: {
      overall: summarizePicks(consensus, now),
      today: summarizePicks(consensus.filter((row) => inWindow(row, now, 0)), now),
      week: summarizePicks(consensus.filter((row) => inWindow(row, now, 7)), now),
      allTime: summarizePicks(consensus, now),
      pendingConsensus: graded.pending.filter((row) => row.source === CONSENSUS_SOURCE).length,
      settledConsensus: consensus.length,
    },
    sources: sourceStats,
    markets: summarizeMarkets(consensus),
    verdicts: summarizeVerdicts(consensus),
    weights,
    scoreboard: scoreboard || prior.scoreboard || { source: 'espn', finished: results.length, verifiedAt: now.toISOString() },
  };
}

function buildTrackRecordFromSlimPrior({ prior, pending, newlySettled, settled, registry, baseWeights, scoreboard, now, results }) {
  const consensusNew = (newlySettled || []).filter((row) => row.source === CONSENSUS_SOURCE);
  const consensusPublic = settled.filter((row) => row.source === CONSENSUS_SOURCE);
  const sourceStats = mergeSourceStats(prior.sources, newlySettled, registry, baseWeights);
  const weights = Object.fromEntries(sourceStats.map((row) => [row.id, row.weight]));
  const allTime = mergeKpis(prior.kpis?.allTime, consensusNew, now);
  return {
    schema: TRACK_RECORD_SCHEMA,
    updatedAt: now.toISOString(),
    pendingCount: pending.length,
    settledCount: (prior.settledCount || 0) + (newlySettled || []).length,
    pending,
    settled,
    settledIds: [...new Set([...(prior.settledIds || []), ...(prior.settled || []).map((row) => row.id), ...(newlySettled || []).map((row) => row.id)])],
    kpis: {
      overall: allTime,
      today: summarizePicks(consensusPublic.filter((row) => inWindow(row, now, 0)), now),
      week: summarizePicks(consensusPublic.filter((row) => inWindow(row, now, 7)), now),
      allTime,
      pendingConsensus: pending.filter((row) => row.source === CONSENSUS_SOURCE).length,
      settledConsensus: (prior.kpis?.settledConsensus || 0) + consensusNew.length,
    },
    sources: sourceStats,
    markets: mergeMarketStats(prior.markets, consensusNew, now),
    verdicts: mergeVerdictStats(prior.verdicts, consensusNew, now),
    weights,
    scoreboard: scoreboard || prior.scoreboard || { source: 'espn', finished: results.length, verifiedAt: now.toISOString() },
  };
}

function mergeKpis(previous, incoming, now) {
  const base = previous || summarizePicks([], now);
  const added = summarizePicks(incoming || [], now);
  const won = (base.won || 0) + (added.won || 0);
  const lost = (base.lost || 0) + (added.lost || 0);
  const voids = (base.void || 0) + (added.void || 0);
  const settled = (base.settled || 0) + (added.settled || 0);
  const profit = round2((base.profit || 0) + (added.profit || 0));
  const stake = (base.stake || 0) + (added.stake || 0);
  const decided = won + lost;
  return {
    settled,
    won,
    lost,
    void: voids,
    winRate: settled ? won / settled : null,
    hitRate: decided ? won / decided : null,
    roi: stake ? profit / stake : null,
    profit,
    stake,
    streak: incoming?.length ? currentStreak([...(incoming || [])]) : (base.streak || { type: null, count: 0, label: '—' }),
    asOf: now.toISOString(),
  };
}

function mergeSourceStats(previous, newlySettled, registry, baseWeights) {
  const seeded = summarizeSources([], registry, baseWeights).map((row) => {
    const prior = (previous || []).find((item) => item.id === row.id);
    return prior ? { ...row, ...prior } : row;
  });
  const byId = new Map(seeded.map((row) => [row.id, { ...row }]));
  for (const row of newlySettled || []) {
    if (!row?.source || row.source === CONSENSUS_SOURCE) continue;
    if (!byId.has(row.source)) {
      byId.set(row.source, {
        id: row.source,
        name: row.sourceName || row.source,
        baseWeight: Number(baseWeights[row.source] ?? 1) || 1,
        graded: 0, wins: 0, losses: 0, voids: 0, profit: 0, stake: 0,
      });
    }
    const bucket = byId.get(row.source);
    if (row.outcome === 'VOID') bucket.voids = (bucket.voids || 0) + 1;
    else {
      bucket.graded = (bucket.graded || 0) + 1;
      if (row.outcome === 'WON') bucket.wins = (bucket.wins || 0) + 1;
      else bucket.losses = (bucket.losses || 0) + 1;
    }
    if (row.roiEligible) {
      bucket.profit = (bucket.profit || 0) + Number(row.profit || 0);
      bucket.stake = (bucket.stake || 0) + 1;
    }
  }
  return [...byId.values()].map((row) => {
    const hitRate = row.graded ? row.wins / row.graded : null;
    const weight = autoWeight(row.baseWeight, { graded: row.graded, wins: row.wins, hitRate });
    return {
      ...row,
      hitRate,
      roi: row.stake ? row.profit / row.stake : null,
      weight,
      autoWeighted: row.graded >= 15,
      weightBadge: row.graded >= 15 ? `Auto ${weight.toFixed(2)}` : `Base ${Number(row.baseWeight || 1).toFixed(2)}`,
    };
  }).sort((a, b) => (b.graded - a.graded) || ((b.hitRate || -1) - (a.hitRate || -1)) || a.name.localeCompare(b.name));
}

function mergeMarketStats(previous, incoming, now) {
  const byMarket = new Map((previous || []).map((row) => [row.market, row]));
  for (const row of incoming || []) {
    const key = row.market || 'unknown';
    const prior = byMarket.get(key) || { market: key, label: row.marketLabel || key, ...summarizePicks([], now) };
    byMarket.set(key, { ...prior, ...mergeKpis(prior, [row], now), market: key, label: prior.label || row.marketLabel || key });
  }
  return [...byMarket.values()].sort((a, b) => b.settled - a.settled || String(a.label).localeCompare(String(b.label)));
}

function mergeVerdictStats(previous, incoming, now) {
  const order = [
    ['value', 'Verified Value'],
    ['caution', 'High-Odds Caution'],
    ['trap', 'Market Trap'],
  ];
  return order.map(([verdict, label]) => {
    const prior = (previous || []).find((row) => row.verdict === verdict) || { verdict, label, ...summarizePicks([], now) };
    const added = (incoming || []).filter((row) => row.verdict === verdict);
    return { ...prior, ...mergeKpis(prior, added, now), verdict, label };
  });
}

export function publicTrackRecord(record) {
  const next = record || emptyTrackRecord();
  const pending = (next.pending || []).filter((row) => row.source === CONSENSUS_SOURCE);
  const settled = [...(next.settled || [])].sort((a, b) => String(b.kickoff || '').localeCompare(String(a.kickoff || '')));
  const consensus = settled.filter((row) => row.source === CONSENSUS_SOURCE);
  const others = settled.filter((row) => row.source !== CONSENSUS_SOURCE);
  return {
    ...next,
    pendingCount: next.kpis?.pendingConsensus ?? pending.length,
    pending: pending.slice(0, 120),
    settled: [...consensus, ...others].slice(0, 400),
    settledIds: [...new Set([...(next.settledIds || []), ...settled.map((row) => row.id).filter(Boolean)])].slice(-25000),
    slim: true,
  };
}

export function isSlimTrackRecord(record) {
  if (!record) return false;
  if (record.slim) return true;
  const settledCount = Number(record.settledCount || 0);
  return settledCount > 0 && Array.isArray(record.settled) && record.settled.length < settledCount;
}

export function summarizePicks(rows, now = new Date()) {
  const settled = (rows || []).filter((row) => row.outcome);
  const won = settled.filter((row) => row.outcome === 'WON').length;
  const lost = settled.filter((row) => row.outcome === 'LOST').length;
  const voids = settled.filter((row) => row.outcome === 'VOID').length;
  const decided = won + lost;
  const roiRows = settled.filter((row) => row.roiEligible);
  const profit = roiRows.reduce((sum, row) => sum + Number(row.profit || 0), 0);
  return {
    settled: settled.length,
    won,
    lost,
    void: voids,
    winRate: settled.length ? won / settled.length : null,
    hitRate: decided ? won / decided : null,
    roi: roiRows.length ? profit / roiRows.length : null,
    profit: round2(profit),
    stake: roiRows.length,
    streak: currentStreak(settled),
    asOf: now.toISOString(),
  };
}

export function currentStreak(rows) {
  const decided = [...(rows || [])]
    .filter((row) => row.outcome === 'WON' || row.outcome === 'LOST')
    .sort((a, b) => String(b.kickoff || '').localeCompare(String(a.kickoff || '')));
  if (!decided.length) return { type: null, count: 0, label: '—' };
  const type = decided[0].outcome;
  let count = 0;
  for (const row of decided) {
    if (row.outcome !== type) break;
    count += 1;
  }
  return { type, count, label: `${count}${type === 'WON' ? 'W' : 'L'}` };
}

export async function loadHistoricalConsensus({ limit = 8 } = {}) {
  try {
    const { stdout } = await execFileAsync('git', ['log', `--max-count=${limit}`, '--pretty=%H', '--', 'public/data/consensus.json'], {
      cwd: process.cwd(),
      timeout: 8000,
    });
    const hashes = stdout.split('\n').map((row) => row.trim()).filter(Boolean);
    const feeds = [];
    for (const hash of hashes) {
      try {
        const shown = await execFileAsync('git', ['show', `${hash}:public/data/consensus.json`], {
          cwd: process.cwd(),
          timeout: 12000,
          maxBuffer: 80 * 1024 * 1024,
        });
        const feed = JSON.parse(shown.stdout);
        if (Array.isArray(feed?.matches)) feeds.push({ hash, fetchedAt: feed.fetchedAt || null, matches: feed.matches });
      } catch {
        // Skip unreadable historical snapshots.
      }
    }
    return feeds;
  } catch {
    return [];
  }
}

function summarizeSources(settled, registry, baseWeights) {
  const bySource = new Map();
  for (const adapter of registry || []) {
    bySource.set(adapter.id, {
      id: adapter.id,
      name: adapter.name,
      category: adapter.category || null,
      baseWeight: Number(baseWeights[adapter.id] ?? adapter.weight ?? 1) || 1,
      graded: 0,
      wins: 0,
      losses: 0,
      voids: 0,
      profit: 0,
      stake: 0,
    });
  }
  for (const row of settled || []) {
    if (!row?.source || row.source === CONSENSUS_SOURCE) continue;
    if (!bySource.has(row.source)) {
      bySource.set(row.source, {
        id: row.source,
        name: row.sourceName || row.source,
        category: null,
        baseWeight: Number(baseWeights[row.source] ?? 1) || 1,
        graded: 0,
        wins: 0,
        losses: 0,
        voids: 0,
        profit: 0,
        stake: 0,
      });
    }
    const bucket = bySource.get(row.source);
    if (row.outcome === 'VOID') bucket.voids += 1;
    else {
      bucket.graded += 1;
      if (row.outcome === 'WON') bucket.wins += 1;
      else bucket.losses += 1;
    }
    if (row.roiEligible) {
      bucket.profit += Number(row.profit || 0);
      bucket.stake += 1;
    }
  }
  return [...bySource.values()]
    .map((row) => {
      const hitRate = row.graded ? row.wins / row.graded : null;
      const weight = autoWeight(row.baseWeight, { graded: row.graded, wins: row.wins, hitRate });
      return {
        ...row,
        hitRate,
        roi: row.stake ? row.profit / row.stake : null,
        weight,
        autoWeighted: row.graded >= 15,
        weightBadge: row.graded >= 15 ? `Auto ${weight.toFixed(2)}` : `Base ${row.baseWeight.toFixed(2)}`,
      };
    })
    .sort((a, b) => (b.graded - a.graded) || ((b.hitRate || -1) - (a.hitRate || -1)) || a.name.localeCompare(b.name));
}

function summarizeMarkets(rows) {
  const buckets = new Map();
  for (const row of rows || []) {
    const key = row.market || 'unknown';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  }
  return [...buckets.entries()]
    .map(([market, picks]) => ({
      market,
      label: MARKET_LABELS[market] || market,
      ...summarizePicks(picks),
    }))
    .sort((a, b) => b.settled - a.settled || a.label.localeCompare(b.label));
}

function summarizeVerdicts(rows) {
  const order = [
    ['value', 'Verified Value'],
    ['caution', 'High-Odds Caution'],
    ['trap', 'Market Trap'],
  ];
  return order.map(([verdict, label]) => ({
    verdict,
    label,
    ...summarizePicks((rows || []).filter((row) => row.verdict === verdict)),
  }));
}

function pickRow({
  match,
  source,
  sourceName,
  market,
  pick,
  label,
  odds,
  probability,
  capturedAt,
  verdict = null,
  verdictLabel = null,
  investigationHeadline = null,
}) {
  if (!match?.home || !match?.away || !market || !pick) return null;
  const price = Number(odds);
  return {
    id: `${match.id || `${match.home}|${match.away}|${match.kickoff}`}:${source}:${market}:${pick}`,
    matchId: match.id || null,
    date: utcDate(match.kickoff),
    kickoff: match.kickoff || null,
    home: match.home,
    away: match.away,
    fixture: `${match.home} vs ${match.away}`,
    league: match.league || null,
    market,
    marketLabel: MARKET_LABELS[market] || market,
    pick,
    label: label || pick,
    odds: price > 1 ? round2(price) : null,
    probability: Number.isFinite(Number(probability)) ? Number(probability) : null,
    source,
    sourceName: sourceName || source,
    verdict,
    verdictLabel,
    investigationHeadline,
    capturedAt,
  };
}

function oddsForPick(match, marketId, pick) {
  const market = match?.markets?.[marketId];
  if (market?.pick === pick && Number(market.sportyOdds) > 1) return Number(market.sportyOdds);
  return null;
}

function inWindow(row, now, days) {
  const kickoff = Date.parse(row.kickoff || row.settledAt || '');
  if (!Number.isFinite(kickoff)) return false;
  if (days === 0) return utcDate(kickoff) === utcDate(now);
  return kickoff >= now.getTime() - days * 86400000;
}

function utcDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function emptyKpiSet() {
  const empty = summarizePicks([]);
  return {
    overall: empty,
    today: empty,
    week: empty,
    allTime: empty,
    pendingConsensus: 0,
    settledConsensus: 0,
  };
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}
