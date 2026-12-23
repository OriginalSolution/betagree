import { fetchJson, mapPool } from './http.mjs';
import { outcomeForMarket, pickWins } from './markets.mjs';

const LEAGUES = [
  'all', 'eng.1', 'eng.2', 'eng.3', 'eng.4', 'eng.league_cup', 'eng.fa',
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
      return await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${date}`,
        { timeoutMs: 15000, retries: 0 },
      );
    } catch {
      return null;
    }
  });

  const byId = new Map();
  for (const book of books) {
    for (const event of book?.events || []) {
      const parsed = parseFinished(event);
      if (parsed) byId.set(parsed.id, parsed);
    }
  }
  return [...byId.values()];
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
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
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
