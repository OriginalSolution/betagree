import { fixture, parseIso, probs1x2 } from './picks.mjs';
import { isSrlMatch } from './srl.mjs';

export const BETMINES_PREDICTION_MAP = {
  '1': { market: '1x2', pick: 'home', label: 'Home win' },
  X: { market: '1x2', pick: 'draw', label: 'Draw' },
  '2': { market: '1x2', pick: 'away', label: 'Away win' },
  '1X': { market: 'dc', pick: 'dc1x', label: 'Home or Draw' },
  '12': { market: 'dc', pick: 'dc12', label: 'Home or Away' },
  X2: { market: 'dc', pick: 'dcX2', label: 'Draw or Away' },
  O15: { market: 'ou15', pick: 'over', label: 'Over 1.5' },
  U15: { market: 'ou15', pick: 'under', label: 'Under 1.5' },
  O25: { market: 'ou25', pick: 'over', label: 'Over 2.5' },
  U25: { market: 'ou25', pick: 'under', label: 'Under 2.5' },
  O35: { market: 'ou35', pick: 'over', label: 'Over 3.5' },
  U35: { market: 'ou35', pick: 'under', label: 'Under 3.5' },
  GG: { market: 'btts', pick: 'yes', label: 'BTTS Yes' },
  NG: { market: 'btts', pick: 'no', label: 'BTTS No' },
};

export const TREND_EVENT_MAP = {
  Win: { market: '1x2', pick: 'home' },
  WinHome: { market: '1x2', pick: 'home' },
  WinAway: { market: '1x2', pick: 'away' },
  Draw: { market: '1x2', pick: 'draw' },
  NoDefeat: { market: 'dc', pick: 'dc1x' },
  NoDefeatHome: { market: 'dc', pick: 'dc1x' },
  NoDefeatAway: { market: 'dc', pick: 'dcX2' },
  GG: { market: 'btts', pick: 'yes' },
  NG: { market: 'btts', pick: 'no' },
  O15: { market: 'ou15', pick: 'over' },
  O25: { market: 'ou25', pick: 'over' },
  O35: { market: 'ou35', pick: 'over' },
  U15: { market: 'ou15', pick: 'under' },
  U25: { market: 'ou25', pick: 'under' },
  U35: { market: 'ou35', pick: 'under' },
};

export const ADVANCED_EVENT_MAP = {
  totalOver15: { market: 'ou15', pick: 'over' },
  totalOver25: { market: 'ou25', pick: 'over' },
  totalOver35: { market: 'ou35', pick: 'over' },
  totalUnder25: { market: 'ou25', pick: 'under' },
  totalUnder35: { market: 'ou35', pick: 'under' },
  totalWinning: { market: '1x2', pick: 'home' },
  homeWinning: { market: '1x2', pick: 'home' },
  awayWinning: { market: '1x2', pick: 'away' },
  totalGG: { market: 'btts', pick: 'yes' },
  homeGG: { market: 'btts', pick: 'yes' },
  awayGG: { market: 'btts', pick: 'yes' },
};

export function asArray(value) {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object');
  if (value && typeof value === 'object') {
    for (const key of ['fixtures', 'data', 'items', 'content', 'results']) {
      if (Array.isArray(value[key])) return value[key].filter((row) => row && typeof row === 'object');
    }
  }
  return [];
}

export function pct01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function teamName(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.trim() || null;
  return String(value.name || value.teamName || '').trim() || null;
}

export function leagueLabel(row) {
  const league = row?.league && typeof row.league === 'object' ? row.league : null;
  const name = league?.name || row?.leagueName || (typeof row?.league === 'string' ? row.league : null);
  const country = league?.country?.name || row?.country?.name || row?.countryName || null;
  if (country && name) return `${country} · ${name}`;
  return name || country || null;
}

export function mapPrediction(code) {
  const key = String(code || '').trim().toUpperCase();
  return BETMINES_PREDICTION_MAP[key] || BETMINES_PREDICTION_MAP[String(code || '').trim()] || null;
}

export function formScore(form) {
  const text = String(form || '').toUpperCase().replace(/[^WDL]/g, '');
  if (!text) return null;
  let points = 0;
  for (const ch of text) points += ch === 'W' ? 1 : ch === 'D' ? 0.5 : 0;
  return points / text.length;
}

export function ftsRateFromSeason(stats, side = 'total') {
  const failed = stats?.failedToScore;
  const played = num(stats?.totalMatches ?? stats?.games ?? stats?.played);
  const count = num(failed?.[side] ?? failed?.total ?? failed);
  if (count == null) return null;
  if (played && played > 0) return Math.max(0, Math.min(1, count / played));
  if (count <= 1) return count;
  return null;
}

export function parseFixtureRow(row, { allowLive = false } = {}) {
  if (!row || typeof row !== 'object') return null;
  const home = teamName(row.localTeam) || teamName(row.homeTeam) || teamName(row.home);
  const away = teamName(row.visitorTeam) || teamName(row.awayTeam) || teamName(row.away);
  const kickoff = parseIso(row.dateTime || row.date || row.kickoff);
  if (!home || !away || !kickoff) return null;
  const status = String(row.timeStatus || row.status || 'NS').toUpperCase();
  if (!allowLive && status && !['NS', 'NOT STARTED', ''].includes(status) && status !== 'LIVE') {
    if (['FT', 'AET', 'PEN', 'POSTP', 'CANCL', 'ABAN'].includes(status)) return null;
  }
  if (status === 'LIVE' && !allowLive) return null;
  const league = leagueLabel(row);
  const parsed = {
    id: row.id != null ? String(row.id) : null,
    home,
    away,
    kickoff,
    league,
    leagueId: row.league?.id ?? row.leagueId ?? null,
    country: row.league?.country?.name || row.countryName || null,
    timeStatus: status || 'NS',
    prediction: row.prediction || row.bestOdd || row.bestOdds || null,
    predictionOdd: num(row.predictionOddValue ?? row.bestOddValue),
    bestOddProbability: pct01(row.bestOddProbability),
    probability: row.probability || null,
    odds: extractOdds(row),
    homeForm: row.localTeam?.lastFiveMatches || null,
    awayForm: row.visitorTeam?.lastFiveMatches || null,
  };
  if (isSrlMatch(parsed)) return null;
  return parsed;
}

export function fixtureToAdapterMarkets(row) {
  const markets = {};
  const prob = row.probability || {};
  const one = probs1x2(prob.home, prob.draw, prob.away);
  if (one) markets['1x2'] = one;
  addBinaryMarket(markets, 'dc', 'dc1x', pct01(prob.home_draw), pct01(prob.draw_away) != null || pct01(prob.home_away) != null
    ? { dc1x: pct01(prob.home_draw), dc12: pct01(prob.home_away), dcX2: pct01(prob.draw_away) }
    : null);
  addOuMarket(markets, 'ou15', pct01(prob.over_1_5), pct01(prob.under_1_5));
  addOuMarket(markets, 'ou25', pct01(prob.over_2_5), pct01(prob.under_2_5));
  addOuMarket(markets, 'ou35', pct01(prob.over_3_5), pct01(prob.under_3_5));
  const btts = pct01(prob.btts);
  if (btts != null) {
    markets.btts = {
      pick: btts >= 0.5 ? 'yes' : 'no',
      probability: btts >= 0.5 ? btts : 1 - btts,
      probs: { yes: btts, no: pct01(prob.btts_no) ?? 1 - btts },
    };
  }
  const mapped = mapPrediction(row.prediction);
  if (mapped && mapped.pick !== 'no') {
    const current = markets[mapped.market];
    const probability = row.bestOddProbability ?? current?.probability ?? 0.58;
    markets[mapped.market] = {
      ...(current || {}),
      pick: mapped.pick,
      probability,
      probs: current?.probs,
    };
  }
  return markets;
}

export function parseAdapterFixture(row) {
  const parsed = parseFixtureRow(row, { allowLive: false });
  if (!parsed) return null;
  const markets = fixtureToAdapterMarkets(parsed);
  if (!Object.keys(markets).length) return null;
  return fixture(parsed.home, parsed.away, parsed.kickoff, markets, {
    id: parsed.id,
    league: parsed.league,
    odds: parsed.odds,
    betmines: {
      prediction: parsed.prediction,
      predictionOdd: parsed.predictionOdd,
      bestOddProbability: parsed.bestOddProbability,
    },
  });
}

export function parseFixturesPayload(raw) {
  return asArray(typeof raw === 'string' ? safeJson(raw) : raw)
    .map(parseAdapterFixture)
    .filter(Boolean);
}

export function parseFixtureInfo(raw) {
  const row = typeof raw === 'string' ? safeJson(raw) : raw;
  if (!row || typeof row !== 'object') return null;
  const home = row.localTeam || {};
  const away = row.visitorTeam || {};
  return {
    id: row.id != null ? String(row.id) : null,
    home: teamName(home),
    away: teamName(away),
    kickoff: parseIso(row.dateTime || row.date),
    league: leagueLabel(row),
    prediction: row.bestOdd || row.prediction || null,
    predictionOdd: num(row.bestOddValue ?? row.predictionOddValue),
    bestOddProbability: pct01(row.bestOddProbability),
    homeForm: home.lastFiveMatches || null,
    awayForm: away.lastFiveMatches || null,
    homeFts: ftsRateFromSeason(home.seasonStats, 'total'),
    awayFts: ftsRateFromSeason(away.seasonStats, 'total'),
    homeScored: num(home.last10AverageScored ?? home.seasonStats?.avgGoalsPerGameScored),
    awayScored: num(away.last10AverageScored ?? away.seasonStats?.avgGoalsPerGameScored),
    homeConceded: num(home.last10AverageConceded ?? home.seasonStats?.avgGoalsPerGameConceded),
    awayConceded: num(away.last10AverageConceded ?? away.seasonStats?.avgGoalsPerGameConceded),
    homeCleanSheet: pct01(home.cleanSheetPercentage),
    awayCleanSheet: pct01(away.cleanSheetPercentage),
  };
}

export function parseSuggestedBets(raw) {
  const slips = asArray(typeof raw === 'string' ? safeJson(raw) : raw);
  const picks = [];
  for (const slip of slips) {
    for (const item of slip.fixtures || []) {
      const nested = item.fixture || item;
      const parsed = parseFixtureRow(nested, { allowLive: true });
      if (!parsed) continue;
      const code = item.betResult || nested.bestOdd || nested.prediction;
      const mapped = mapPrediction(code);
      if (!mapped || mapped.pick === 'no') continue;
      picks.push({
        ...parsed,
        prediction: code,
        predictionOdd: num(item.betResultQuote ?? parsed.predictionOdd),
        mapped,
        sourceTab: 'suggested',
      });
    }
  }
  return picks;
}

export function parseTrendsPayload(raw) {
  const data = typeof raw === 'string' ? safeJson(raw) : raw;
  const rows = [];
  if (Array.isArray(data) && data[0]?.trends) {
    for (const group of data) {
      for (const trend of group.trends || []) rows.push(normalizeTrend(trend, group.fixtureId));
    }
  } else {
    for (const trend of asArray(data)) rows.push(normalizeTrend(trend));
  }
  return rows.filter(Boolean);
}

export function parseAdvancedTeams(raw) {
  return asArray(typeof raw === 'string' ? safeJson(raw) : raw).map((row) => ({
    team: teamName(row.team) || row.teamName || null,
    teamId: row.team?.id ?? null,
    league: row.league?.name || row.leagueName || null,
    leagueId: row.league?.id ?? null,
    country: row.countryName || row.league?.country?.name || null,
    matches: num(row.nbMatches),
    occurrences: num(row.occurrences),
    frequency: pct01(row.frequency) ?? (num(row.nbMatches) ? num(row.occurrences) / num(row.nbMatches) : null),
  })).filter((row) => row.team);
}

export function parseLeagueStats(raw) {
  return asArray(typeof raw === 'string' ? safeJson(raw) : raw).map((row) => {
    const season = row.season || {};
    return {
      id: row.id ?? null,
      name: row.name || null,
      country: row.country?.name || row.countryName || null,
      playing: Boolean(row.playing),
      avgGoals: num(season.avg_goals_per_match),
      avgHomeGoals: num(season.avg_homegoals_per_match),
      avgAwayGoals: num(season.avg_awaygoals_per_match),
      btts: pct01(season.btts),
      over15: pct01(season.goalLine?.over?._1_5),
      over25: pct01(season.goalLine?.over?._2_5),
      over35: pct01(season.goalLine?.over?._3_5),
      under35: pct01(season.goalLine?.under?._3_5),
      homeWin: pct01(season.percentage1),
      draw: pct01(season.percentageX),
      awayWin: pct01(season.percentage2),
      played: num(season.number_of_matches_played ?? season.totalMatches),
    };
  }).filter((row) => row.name);
}

export function parseLeaguesCatalog(raw) {
  const countries = asArray(typeof raw === 'string' ? safeJson(raw) : raw);
  const leagues = [];
  for (const country of countries) {
    for (const league of country.leagues || []) {
      leagues.push({
        id: league.id ?? null,
        name: league.name || null,
        country: country.name || null,
        seasonId: league.currentSeasonId ?? null,
        important: Boolean(league.isImportant),
        cup: Boolean(league.isCup),
        priority: num(league.priority),
      });
    }
  }
  return leagues.filter((row) => row.name);
}

export function parseTopLeagues(raw) {
  return asArray(typeof raw === 'string' ? safeJson(raw) : raw).map((row) => ({
    id: row.league?.id ?? row.id ?? null,
    name: row.league?.name || row.name || null,
    country: row.league?.country?.name || null,
    important: Boolean(row.league?.isImportant ?? true),
    priority: num(row.priority ?? row.league?.priority),
    seasonId: row.league?.currentSeasonId ?? null,
  })).filter((row) => row.name);
}

export function parseLoginResponse(raw) {
  const row = typeof raw === 'string' ? safeJson(raw) : raw;
  const token = row?.access_token || row?.token || null;
  if (!token || typeof token !== 'string') return null;
  return {
    token,
    premium: Boolean(row.userSubscription),
    userId: row.id ?? null,
  };
}

export function parseAccountStatus(raw) {
  const row = typeof raw === 'string' ? safeJson(raw) : raw;
  const sub = row?.userSubscription || null;
  return {
    premium: Boolean(sub),
    features: sub
      ? {
          trends: Boolean(sub.trends ?? sub.footballTrends ?? true),
          bestTeams: Boolean(sub.bestTeams ?? sub.advancedTeamStats ?? true),
          predictabilities: Boolean(sub.predictabilities ?? true),
          tips: Boolean(sub.tips ?? true),
        }
      : { trends: false, bestTeams: false, predictabilities: false, tips: false },
  };
}

function normalizeTrend(trend, fixtureId = null) {
  if (!trend || typeof trend !== 'object') return null;
  const fixtureRow = trend.fixture || {};
  const mapped = TREND_EVENT_MAP[trend.event] || mapPrediction(trend.event);
  return {
    fixtureId: String(fixtureRow.id || fixtureId || trend.fixtureId || ''),
    event: trend.event || null,
    percentage: pct01(trend.percentage),
    occurrences: num(trend.occurrences),
    totalMatches: num(trend.totalMatches),
    consecutive: Boolean(trend.isConsecutive),
    leagueTrend: Boolean(trend.isLeagueTrend),
    team: teamName(trend.team),
    home: teamName(fixtureRow.localTeam),
    away: teamName(fixtureRow.visitorTeam),
    kickoff: parseIso(fixtureRow.dateTime),
    league: leagueLabel(fixtureRow),
    mapped: mapped && mapped.pick !== 'no' ? mapped : null,
  };
}

function extractOdds(row) {
  const src = { ...(row.fixtureOdd || {}), ...row };
  return {
    homeWin: num(src.odd1),
    draw: num(src.oddx),
    awayWin: num(src.odd2),
    dc1x: num(src.odd1x),
    dc12: num(src.odd12),
    dcX2: num(src.oddx2),
    over15: num(src.oddOver15),
    under15: num(src.oddUnder15),
    over25: num(src.oddOver25),
    under25: num(src.oddUnder25),
    over35: num(src.oddOver35),
    under35: num(src.oddUnder35),
    bttsYes: num(src.oddGoal),
    bttsNo: num(src.oddNoGoal),
  };
}

function addOuMarket(markets, id, over, under) {
  if (over == null && under == null) return;
  const pOver = over ?? (under != null ? 1 - under : null);
  if (pOver == null) return;
  markets[id] = {
    pick: pOver >= 0.5 ? 'over' : 'under',
    probability: pOver >= 0.5 ? pOver : 1 - pOver,
    probs: { over: pOver, under: under ?? 1 - pOver },
  };
}

function addBinaryMarket(markets, id, fallbackPick, _ignored, probs) {
  if (!probs) return;
  const entries = Object.entries(probs).filter(([, value]) => value != null);
  if (!entries.length) return;
  const pick = entries.sort((a, b) => b[1] - a[1])[0];
  markets[id] = { pick: pick[0] || fallbackPick, probability: pick[1], probs };
}

function safeJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
