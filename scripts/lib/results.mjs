import { fetchJson, mapPool } from './http.mjs';
import { outcomeForMarket, pickWins } from './markets.mjs';

const LEAGUES = [
  'all', 'eng.1', 'eng.2', 'eng.3', 'eng.4', 'eng.5', 'eng.league_cup', 'eng.fa',
  'esp.1', 'esp.2', 'ger.1', 'ger.2', 'ita.1', 'ita.2', 'fra.1', 'fra.2',
  'ned.1', 'por.1', 'sco.1', 'bel.1', 'tur.1', 'usa.1', 'mex.1', 'bra.1',
  'arg.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
  'fifa.friendly', 'club.friendly', 'rsa.1', 'ind.1', 'jpn.1', 'aus.1',
  'chn.1', 'ksa.1', 'gre.1', 'sui.1', 'aut.1', 'den.1', 'nor.1', 'swe.1',
];

export async function pullFinishedResults({ daysBack = 2 } = {}) {
  const dates = recentDates(daysBack);
  const jobs = [];
  for (const date of dates) for (const league of LEAGUES) jobs.push({ date, league });
  const books = await mapPool(jobs, 8, async ({ date, league }) => {
    try {
      const payload = await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${date}`,
        { timeoutMs: 15000, retries: 1 },
      );
      return { date, league, payload, ok: true };
    } catch (error) {
      return { date, league, payload: null, ok: false, error: error.message };
    }
  });

  const byId = new Map();
  let ok = 0;
  let failed = 0;
  for (const book of books) {
    if (book?.ok) ok += 1;
    else failed += 1;
    for (const event of book?.payload?.events || []) {
      const parsed = parseFinished(event);
      if (parsed) byId.set(parsed.id, parsed);
    }
  }
  const scores365 = await pull365FinishedResults(dates).catch(() => []);
  for (const row of scores365) {
    const key = `${row.home}|${row.away}|${row.kickoff}`;
    if (![...byId.values()].some((item) => item.home === row.home && item.away === row.away && item.kickoff.slice(0, 13) === row.kickoff.slice(0, 13))) {
      byId.set(row.id, row);
    }
  }
  const results = [...byId.values()];
  results.meta = {
    dates,
    requests: jobs.length,
    ok,
    failed,
    finished: results.length,
    espn: results.filter((row) => row.source === 'espn').length,
    scores365: results.filter((row) => row.source === '365scores').length,
  };
  return results;
}

async function pull365FinishedResults(dates) {
  const stamps = dates.map((stamp) => `${stamp.slice(6, 8)}/${stamp.slice(4, 6)}/${stamp.slice(0, 4)}`);
  const books = await mapPool(stamps, 3, async (stamp) => {
    try {
      return await fetchJson(
        `https://webws.365scores.com/web/games/allscores/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&sports=1&startDate=${stamp}&endDate=${stamp}`,
        { timeoutMs: 15000, retries: 1 },
      );
    } catch {
      return null;
    }
  });
  const rows = [];
  for (const book of books) {
    for (const game of book?.games || []) {
      const parsed = parse365Finished(game);
      if (parsed) rows.push(parsed);
    }
  }
  return rows;
}

export function parse365Finished(game) {
  const ended = game?.statusGroup === 4 || /^(ended|finished|ft)$/i.test(String(game?.statusText || game?.shortStatusText || ''));
  if (!ended) return null;
  const home = game?.homeCompetitor;
  const away = game?.awayCompetitor;
  const homeScore = Number(home?.score);
  const awayScore = Number(away?.score);
  if (!home?.name || !away?.name || !Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
  if (homeScore < 0 || awayScore < 0) return null;
  return {
    id: `365:${game.id}`,
    home: home.name,
    away: away.name,
    kickoff: new Date(game.startTime).toISOString(),
    league: game.competitionDisplayName || 'Football',
    score: { home: homeScore, away: awayScore },
    source: '365scores',
  };
}

export function gradeMarketPick(marketId, pick, score) {
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away) || !pick) return null;
  if (marketId === '1x2') {
    const outcome = home > away ? 'home' : home < away ? 'away' : 'draw';
    return { outcome, won: pick === outcome };
  }
  if (marketId === 'ou25') {
    const outcome = home + away > 2.5 ? 'over' : 'under';
    return { outcome, won: pick === outcome };
  }
  if (marketId === 'btts') {
    const outcome = home > 0 && away > 0 ? 'yes' : 'no';
    return { outcome, won: pick === outcome };
  }
  if (marketId === 'dc') {
    const won = pick === 'dc1x' || pick === '1X' || pick === '1x'
      ? home >= away
      : pick === 'dcX2' || pick === 'X2' || pick === 'x2'
        ? away >= home
        : pick === 'dc12' || pick === '12'
          ? home !== away
          : null;
    if (won == null) return null;
    return { outcome: home > away ? 'dc1x' : home < away ? 'dcX2' : 'draw', won };
  }
  const won = pickWins(marketId, pick, score);
  if (won == null) return null;
  return { outcome: outcomeForMarket(marketId, score) || (won ? pick : 'miss'), won };
}

export function parseFinished(event) {
  const competition = event?.competitions?.[0];
  const status = event?.status?.type || competition?.status?.type;
  if (!competition || !status?.completed) return null;
  const home = (competition.competitors || []).find((row) => row.homeAway === 'home');
  const away = (competition.competitors || []).find((row) => row.homeAway === 'away');
  if (!home?.team || !away?.team) return null;
  const homeScore = Number(home.score);
  const awayScore = Number(away.score);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore) || homeScore < 0 || awayScore < 0) return null;
  return {
    id: String(event.id),
    home: home.team.displayName || home.team.name,
    away: away.team.displayName || away.team.name,
    kickoff: new Date(event.date).toISOString(),
    league: event.season?.slug || competition.altGameNote || 'Football',
    score: { home: homeScore, away: awayScore },
    source: 'espn',
  };
}

function recentDates(daysBack) {
  const out = [];
  const now = new Date();
  for (let i = daysBack; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    out.push(`${y}${m}${day}`);
  }
  return out;
}
