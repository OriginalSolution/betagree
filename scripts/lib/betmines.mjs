import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { bookingSelection } from './markets.mjs';
import { matchFixture } from './match.mjs';
import { isSrlMatch, rejectSrlMatches } from './srl.mjs';
import { isNgPick } from './avoid-ng.mjs';
import {
  allowsDisplayedPick,
  isConsensusPick,
  MAX_ODDS_CAP,
  preferredCappedMarket,
} from './standing-rules.mjs';
import { accraDateKey } from './streak-dna.mjs';
import { BETMINES_SNAPSHOT_PATH } from './betmines-client.mjs';
import {
  ADVANCED_EVENT_MAP,
  formScore,
  mapPrediction,
  parseFixtureRow,
} from './betmines-parse.mjs';

export const BETMINES_MAX_LEGS = 10;
export const BETMINES_TABS = [
  { id: 'suggested', label: 'Suggested bets' },
  { id: 'trends', label: 'Trends' },
  { id: 'advanced', label: 'Advanced team stats' },
  { id: 'leagues', label: 'Leagues' },
  { id: 'best-leagues', label: 'Best leagues' },
  { id: 'best-odds', label: 'Best odds' },
];

export async function readBetminesSnapshot(path = BETMINES_SNAPSHOT_PATH) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

export async function writeBetminesSnapshot(snapshot, path = BETMINES_SNAPSHOT_PATH) {
  await mkdir('data', { recursive: true });
  await writeFile(path, JSON.stringify(snapshot));
}

export function buildBetminesBoards(snapshot, matches, { now = new Date(), sourceWeight = 1.15 } = {}) {
  const liveMatches = rejectSrlMatches(matches || []);
  const fixtures = (snapshot?.fixtures || []).map((row) => row.home ? row : parseFixtureRow(row)).filter(Boolean);
  const infoById = snapshot?.infoById || {};
  const trends = snapshot?.trends || [];
  const advanced = snapshot?.advanced || [];
  const leagueStats = snapshot?.leagueStats || [];
  const leagues = [...(snapshot?.topLeagues || []), ...(snapshot?.leagues || [])];
  const suggested = snapshot?.suggested || [];
  const tips = snapshot?.tips || [];

  const enriched = fixtures.map((row) => enrichFixture(row, { infoById, trends, advanced, leagueStats, leagues, liveMatches }));
  const suggestedRows = rankTab(
    (suggested.length ? suggested : tips).map((row) => enrichFixture({ ...row, tab: 'suggested' }, { infoById, trends, advanced, leagueStats, leagues, liveMatches })),
    { sourceWeight },
  );
  const trendRows = rankTab(
    trends.map((trend) => trendToPick(trend, enriched, liveMatches)).filter(Boolean),
    { sourceWeight },
  );
  const advancedRows = rankTab(
    advancedPicks(advanced, enriched, liveMatches),
    { sourceWeight },
  );
  const leagueRows = rankTab(
    leaguePicks(enriched, leagues, liveMatches, 'leagues'),
    { sourceWeight },
  );
  const bestLeagueRows = rankTab(
    bestLeaguePicks(enriched, leagueStats, liveMatches),
    { sourceWeight },
  );
  const bestOddsRows = rankTab(
    enriched.map((row) => bestOddsPick(row, liveMatches)).filter(Boolean),
    { sourceWeight },
  );
  const consensusRows = rankTab(
    bestOddsRows.filter((row) => row.passesStatsFilter && row.consensus),
    { sourceWeight },
  );

  const tabs = {
    suggested: suggestedRows,
    trends: trendRows.length ? trendRows : bestOddsRows.filter((row) => row.trendPct != null),
    advanced: advancedRows.length ? advancedRows : bestOddsRows.filter((row) => row.advancedFreq != null),
    leagues: leagueRows,
    'best-leagues': bestLeagueRows,
    'best-odds': bestOddsRows,
  };

  return {
    generatedAt: now.toISOString(),
    premium: Boolean(snapshot?.premium),
    reachable: Boolean(snapshot?.reachable),
    transport: snapshot?.transport || null,
    xgAvailable: false,
    consensusMarket: groupBoard(consensusRows, now),
    tabs: Object.fromEntries(Object.entries(tabs).map(([id, rows]) => [id, groupBoard(rows, now)])),
  };
}

export function attachBetminesPicks(matches, boards) {
  const byId = new Map();
  for (const row of boards?.consensusMarket?.rows || []) {
    if (row.matchId) byId.set(row.matchId, row);
  }
  return (matches || []).map((match) => {
    const row = byId.get(match.id);
    if (!row) return match;
    return {
      ...match,
      betminesPick: {
        market: row.market,
        pick: row.pick,
        label: row.label,
        odds: row.odds,
        agreement: row.agreement,
        sources: row.sources,
        agreeing: row.agreeing,
        booking: row.booking,
        score: row.score,
      },
    };
  });
}

export function compositeScore(row, { sourceWeight = 1.15 } = {}) {
  const trend = clamp01(row.trendPct ?? row.bestOddProbability ?? 0.5);
  const form = clamp01(((row.homeFormScore ?? 0.5) + (row.awayFormScore ?? 0.5)) / 2);
  const fts = 1 - clamp01(((row.homeFts ?? 0.3) + (row.awayFts ?? 0.3)) / 2);
  const league = clamp01(row.leagueAlign ?? 0.5);
  const consensus = row.consensus ? clamp01((row.agreement || 0) * 0.6 + Math.min(1, (row.sources || 0) / 8) * 0.4) : 0.15;
  const weight = clamp01((Number(sourceWeight) || 1) / 1.45);
  return round4(trend * 0.22 + form * 0.16 + fts * 0.14 + league * 0.14 + consensus * 0.22 + weight * 0.12);
}

export function passesStatsFilter(row) {
  const trendOk = row.trendPct == null ? (row.bestOddProbability || 0) >= 0.62 : row.trendPct >= 0.6;
  const advancedOk = row.advancedFreq == null ? true : row.advancedFreq >= 0.55;
  const formOk = ((row.homeFormScore ?? 0.45) + (row.awayFormScore ?? 0.45)) / 2 >= 0.35;
  const ftsOk = ((row.homeFts ?? 0.35) + (row.awayFts ?? 0.35)) / 2 <= 0.55;
  return Boolean(trendOk && advancedOk && formOk && ftsOk);
}

export function splitDayCodes(rows, { maxLegs = BETMINES_MAX_LEGS } = {}) {
  const days = new Map();
  for (const row of rows || []) {
    const key = row.dateKey || accraDateKey(row.kickoff) || 'unknown';
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(row);
  }
  const grouped = [];
  for (const [dateKey, dayRows] of [...days.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ranked = [...dayRows].sort((a, b) => (b.score || 0) - (a.score || 0) || String(a.kickoff).localeCompare(String(b.kickoff)));
    const slips = [];
    for (let i = 0; i < ranked.length; i += maxLegs) slips.push(ranked.slice(i, i + maxLegs));
    grouped.push({ dateKey, rows: ranked, slips });
  }
  return grouped;
}

export function bookableLegs(rows, matches) {
  const byId = Object.fromEntries((matches || []).map((match) => [match.id, match]));
  const legs = [];
  for (const row of rows || []) {
    if (!row?.consensus || !row.matchId) continue;
    const match = byId[row.matchId];
    if (!match || isSrlMatch(match) || isSrlMatch(row)) continue;
    const market = match.markets?.[row.market];
    const focus = market?.pick === row.pick ? market : preferredCappedMarket(match);
    if (!focus?.pick || isNgPick(focus) || !isConsensusPick(focus) || !allowsDisplayedPick(focus)) continue;
    if (focus.market && focus.market !== row.market && focus.pick !== row.pick) {
      // keep the ranked BetMines market only when consensus agrees on it
      if (!isConsensusPick(market) || market.pick !== row.pick) continue;
    }
    const chosen = market?.pick === row.pick ? market : focus;
    if (isNgPick(chosen) || !allowsDisplayedPick(chosen)) continue;
    const booking = chosen.booking || bookingSelection(match, chosen.market || row.market, chosen.pick);
    if (!booking?.eventId) continue;
    legs.push({
      matchId: match.id,
      home: match.home,
      away: match.away,
      league: match.league,
      kickoff: match.kickoff,
      market: chosen.market || row.market,
      pick: chosen.pick,
      label: chosen.label || row.label,
      odds: chosen.sportyOdds ?? row.odds,
      agreeing: chosen.agreeing ?? row.agreeing,
      sources: chosen.sources ?? row.sources,
      ...booking,
    });
  }
  return uniqueMatchLegs(legs);
}

function enrichFixture(row, ctx) {
  const info = (row.id && ctx.infoById[row.id]) || {};
  const match = findMatch(row, ctx.liveMatches);
  const mapped = mapPrediction(row.prediction || info.prediction);
  const trend = bestTrend(row, mapped, ctx.trends);
  const advanced = bestAdvanced(row, mapped, ctx.advanced);
  const league = leagueBaseline(row, ctx.leagueStats);
  const homeForm = info.homeForm || row.homeForm;
  const awayForm = info.awayForm || row.awayForm;
  const consensusMarket = mapped && match?.markets?.[mapped.market];
  const consensus = Boolean(
    mapped
    && mapped.pick !== 'no'
    && consensusMarket
    && isConsensusPick(consensusMarket)
    && consensusMarket.pick === mapped.pick,
  );
  const odds = consensusMarket?.sportyOdds ?? mappedOdds(row, mapped);
  return {
    ...row,
    tab: row.tab || null,
    matchId: match?.id || null,
    mapped,
    market: mapped?.market || null,
    pick: mapped?.pick || null,
    label: mapped?.label || row.prediction || null,
    odds,
    homeForm,
    awayForm,
    homeFormScore: formScore(homeForm),
    awayFormScore: formScore(awayForm),
    homeFts: info.homeFts ?? match?.formDna?.home?.ftsRate ?? null,
    awayFts: info.awayFts ?? match?.formDna?.away?.ftsRate ?? null,
    trendPct: trend?.percentage ?? row.bestOddProbability ?? null,
    trendEvent: trend?.event || null,
    advancedFreq: advanced?.frequency ?? null,
    leagueAlign: leagueAlign(mapped, league),
    leagueAvgGoals: league?.avgGoals ?? match?.leagueBaseline?.avgGoals ?? null,
    consensus,
    agreement: consensusMarket?.agreement ?? null,
    agreeing: consensusMarket?.agreeing ?? 0,
    sources: consensusMarket?.sources ?? 0,
    booking: consensusMarket?.booking || (match && mapped ? bookingSelection(match, mapped.market, mapped.pick) : null),
    dateKey: accraDateKey(row.kickoff),
    xgAvailable: false,
  };
}

function bestOddsPick(row, matches) {
  const enriched = row.mapped ? row : enrichFixture(row, { infoById: {}, trends: [], advanced: [], leagueStats: [], leagues: [], liveMatches: matches });
  if (!enriched.mapped || enriched.mapped.pick === 'no') return null;
  if (isSrlMatch(enriched)) return null;
  const next = {
    ...enriched,
    tab: 'best-odds',
    passesStatsFilter: passesStatsFilter(enriched),
  };
  next.score = compositeScore(next);
  return next;
}

function trendToPick(trend, fixtures, matches) {
  if (!trend?.mapped || trend.mapped.pick === 'no') return null;
  const fixture = fixtures.find((row) => row.id && trend.fixtureId && String(row.id) === String(trend.fixtureId))
    || fixtures.find((row) => row.home === trend.home && row.away === trend.away);
  const base = fixture || {
    id: trend.fixtureId,
    home: trend.home,
    away: trend.away,
    kickoff: trend.kickoff,
    league: trend.league,
    prediction: trend.event,
  };
  if (!base.home || !base.away) return null;
  const match = findMatch(base, matches);
  const market = match?.markets?.[trend.mapped.market];
  const row = {
    ...base,
    tab: 'trends',
    mapped: trend.mapped,
    market: trend.mapped.market,
    pick: trend.mapped.pick,
    label: trend.mapped.label || trend.event,
    trendPct: trend.percentage,
    trendEvent: trend.event,
    matchId: match?.id || null,
    consensus: Boolean(market && isConsensusPick(market) && market.pick === trend.mapped.pick),
    agreement: market?.agreement ?? null,
    agreeing: market?.agreeing ?? 0,
    sources: market?.sources ?? 0,
    odds: market?.sportyOdds ?? null,
    booking: market?.booking || null,
    dateKey: accraDateKey(base.kickoff),
    homeFormScore: formScore(base.homeForm),
    awayFormScore: formScore(base.awayForm),
  };
  row.passesStatsFilter = passesStatsFilter(row);
  row.score = compositeScore(row);
  return row;
}

function advancedPicks(advanced, fixtures, matches) {
  const rows = [];
  for (const team of advanced || []) {
    for (const fixture of fixtures) {
      if (fixture.home !== team.team && fixture.away !== team.team) continue;
      const mapped = fixture.mapped;
      if (!mapped || mapped.pick === 'no') continue;
      const match = findMatch(fixture, matches);
      const market = match?.markets?.[mapped.market];
      const row = {
        ...fixture,
        tab: 'advanced',
        advancedFreq: team.frequency,
        advancedTeam: team.team,
        matchId: match?.id || fixture.matchId || null,
        consensus: Boolean(market && isConsensusPick(market) && market.pick === mapped.pick),
        agreement: market?.agreement ?? fixture.agreement,
        agreeing: market?.agreeing ?? fixture.agreeing,
        sources: market?.sources ?? fixture.sources,
        odds: market?.sportyOdds ?? fixture.odds,
      };
      row.passesStatsFilter = passesStatsFilter(row);
      row.score = compositeScore(row);
      rows.push(row);
    }
  }
  return uniqueFixturePicks(rows);
}

function leaguePicks(fixtures, leagues, matches, tab) {
  const important = new Set((leagues || []).filter((row) => row.important || (row.priority != null && row.priority <= 3)).map((row) => row.name));
  return fixtures
    .filter((row) => row.mapped && row.mapped.pick !== 'no')
    .filter((row) => !important.size || important.has(row.league?.split(' · ').pop()) || important.has(row.league) || row.league)
    .map((row) => {
      const next = { ...row, tab };
      next.passesStatsFilter = passesStatsFilter(next);
      next.score = compositeScore(next);
      return next;
    });
}

function bestLeaguePicks(fixtures, leagueStats, matches) {
  const rankedLeagues = [...(leagueStats || [])]
    .filter((row) => (row.played || 0) >= 8)
    .sort((a, b) => leagueMarketScore(b) - leagueMarketScore(a));
  const top = new Set(rankedLeagues.slice(0, 40).map((row) => row.name));
  return fixtures
    .filter((row) => row.mapped && row.mapped.pick !== 'no')
    .filter((row) => !top.size || top.has(row.league?.split(' · ').pop()) || top.has(row.league))
    .map((row) => {
      const stats = leagueStats.find((item) => item.name === row.league?.split(' · ').pop() || item.name === row.league);
      const next = {
        ...row,
        tab: 'best-leagues',
        leagueAlign: leagueAlign(row.mapped, stats),
        leagueAvgGoals: stats?.avgGoals ?? row.leagueAvgGoals,
      };
      next.passesStatsFilter = passesStatsFilter(next);
      next.score = compositeScore(next);
      return next;
    });
}

function rankTab(rows, { sourceWeight }) {
  return uniqueFixturePicks(rows)
    .filter((row) => row?.home && row?.away && row?.market && row?.pick && row.pick !== 'no')
    .filter((row) => !isSrlMatch(row) && !isNgPick(row))
    .map((row) => ({ ...row, score: compositeScore(row, { sourceWeight }) }))
    .sort((a, b) => (b.score || 0) - (a.score || 0) || String(a.kickoff).localeCompare(String(b.kickoff)));
}

function groupBoard(rows, now) {
  const todayKey = accraDateKey(now);
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => accraDateKey(new Date(now.getTime() + i * 86400000))));
  const slimRows = (rows || []).slice(0, 80).map(slimBoardRow);
  return {
    rows: slimRows,
    today: slimRows.filter((row) => row.dateKey === todayKey),
    week: slimRows.filter((row) => weekKeys.has(row.dateKey)),
    days: splitDayCodes(slimRows.filter((row) => weekKeys.has(row.dateKey))),
  };
}

function slimBoardRow(row) {
  return {
    id: row.id || `${row.home}-${row.away}-${row.kickoff}`,
    matchId: row.matchId || null,
    home: row.home,
    away: row.away,
    league: row.league,
    kickoff: row.kickoff,
    dateKey: row.dateKey,
    tab: row.tab,
    market: row.market,
    pick: row.pick,
    label: row.label,
    odds: row.odds ?? null,
    score: row.score ?? null,
    trendPct: row.trendPct ?? null,
    homeForm: row.homeForm || null,
    awayForm: row.awayForm || null,
    homeFts: row.homeFts ?? null,
    awayFts: row.awayFts ?? null,
    advancedFreq: row.advancedFreq ?? null,
    leagueAlign: row.leagueAlign ?? null,
    leagueAvgGoals: row.leagueAvgGoals ?? null,
    consensus: Boolean(row.consensus),
    agreement: row.agreement ?? null,
    agreeing: row.agreeing ?? 0,
    sources: row.sources ?? 0,
    passesStatsFilter: Boolean(row.passesStatsFilter),
    booking: row.booking || null,
    oddsException: row.odds != null && row.odds > MAX_ODDS_CAP ? row.oddsException || null : null,
  };
}

function findMatch(row, matches) {
  if (!row?.home || !row?.away) return null;
  const hit = matchFixture({ home: row.home, away: row.away, kickoff: row.kickoff }, matches || []);
  return hit?.candidate || null;
}

function bestTrend(row, mapped, trends) {
  const related = (trends || []).filter((trend) => {
    if (row.id && trend.fixtureId && String(row.id) === String(trend.fixtureId)) return true;
    return trend.home === row.home && trend.away === row.away;
  });
  if (!related.length) return null;
  const aligned = mapped ? related.filter((trend) => trend.mapped?.market === mapped.market && trend.mapped?.pick === mapped.pick) : related;
  return (aligned.length ? aligned : related).sort((a, b) => (b.percentage || 0) - (a.percentage || 0))[0];
}

function bestAdvanced(row, mapped, advanced) {
  const hits = (advanced || []).filter((team) => team.team === row.home || team.team === row.away);
  if (!hits.length) return null;
  if (!mapped) return hits.sort((a, b) => (b.frequency || 0) - (a.frequency || 0))[0];
  const eventHits = hits.filter((team) => {
    const event = Object.entries(ADVANCED_EVENT_MAP).find(([, value]) => value.market === mapped.market && (value.pick === mapped.pick || mapped.market !== '1x2'));
    return Boolean(event);
  });
  return (eventHits.length ? eventHits : hits).sort((a, b) => (b.frequency || 0) - (a.frequency || 0))[0];
}

function leagueBaseline(row, leagueStats) {
  const name = row.league?.split(' · ').pop() || row.league;
  return (leagueStats || []).find((item) => item.name === name || item.id === row.leagueId) || null;
}

function leagueAlign(mapped, league) {
  if (!mapped || !league) return 0.5;
  if (mapped.market === 'ou15') return league.over15 ?? 0.5;
  if (mapped.market === 'ou25') return mapped.pick === 'over' ? (league.over25 ?? 0.5) : 1 - (league.over25 ?? 0.5);
  if (mapped.market === 'ou35') return mapped.pick === 'under' ? (league.under35 ?? 0.5) : 1 - (league.under35 ?? 0.5);
  if (mapped.market === 'btts') return mapped.pick === 'yes' ? (league.btts ?? 0.5) : 1 - (league.btts ?? 0.5);
  if (mapped.market === '1x2' && mapped.pick === 'home') return league.homeWin ?? 0.5;
  if (mapped.market === '1x2' && mapped.pick === 'away') return league.awayWin ?? 0.5;
  if (mapped.market === '1x2' && mapped.pick === 'draw') return league.draw ?? 0.3;
  if (league.avgGoals != null) {
    if (mapped.pick === 'over') return clamp01(league.avgGoals / 3.2);
    if (mapped.pick === 'under') return clamp01(1.1 - league.avgGoals / 4);
  }
  return 0.5;
}

function leagueMarketScore(league) {
  return (league.over15 || 0) * 0.3 + (league.btts || 0) * 0.2 + (league.avgGoals || 0) / 5 + ((league.played || 0) >= 8 ? 0.2 : 0);
}

function mappedOdds(row, mapped) {
  if (!mapped) return row.predictionOdd ?? null;
  const odds = row.odds || {};
  if (mapped.market === '1x2') return mapped.pick === 'home' ? odds.homeWin : mapped.pick === 'away' ? odds.awayWin : odds.draw;
  if (mapped.market === 'dc') return odds[mapped.pick] ?? row.predictionOdd;
  if (mapped.market === 'ou15') return mapped.pick === 'over' ? odds.over15 : odds.under15;
  if (mapped.market === 'ou25') return mapped.pick === 'over' ? odds.over25 : odds.under25;
  if (mapped.market === 'ou35') return mapped.pick === 'over' ? odds.over35 : odds.under35;
  if (mapped.market === 'btts') return mapped.pick === 'yes' ? odds.bttsYes : odds.bttsNo;
  return row.predictionOdd ?? null;
}

function uniqueFixturePicks(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows || []) {
    const key = `${row.matchId || ''}|${row.home}|${row.away}|${row.market}|${row.pick}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function uniqueMatchLegs(legs) {
  const seen = new Set();
  const out = [];
  for (const leg of legs) {
    const key = leg.eventId || leg.matchId;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(leg);
  }
  return out;
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}
