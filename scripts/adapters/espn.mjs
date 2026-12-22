import { fetchJson, mapPool } from '../lib/http.mjs';
import { americanToDecimal, impliedFromOdds } from '../lib/odds.mjs';

export const sourceId = 'espn';
export const meta = {
  id: 'espn',
  name: 'ESPN / DraftKings',
  category: 'bookmaker',
  weight: 0.95,
};
export const pull = pullEspn;


const LEAGUES = [
  'all', 'eng.1', 'eng.2', 'eng.3', 'eng.4', 'eng.league_cup', 'eng.fa',
  'esp.1', 'esp.2', 'ger.1', 'ger.2', 'ita.1', 'ita.2', 'fra.1', 'fra.2',
  'ned.1', 'por.1', 'sco.1', 'bel.1', 'tur.1', 'usa.1', 'mex.1', 'bra.1',
  'arg.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
  'fifa.friendly', 'club.friendly', 'rsa.1', 'ind.1', 'jpn.1', 'aus.1',
  'chn.1', 'ksa.1', 'gre.1', 'sui.1', 'aut.1', 'den.1', 'nor.1', 'swe.1',
];

export async function pullEspn({ days = 3 } = {}) {
  const dates = upcomingDates(days);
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
      const parsed = parseEvent(event);
      if (parsed) byId.set(parsed.id, parsed);
    }
  }
  const fixtures = [...byId.values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  if (!fixtures.length) throw new Error('ESPN returned no fixtures');
  return { source: sourceId, fixtures };
}

function parseEvent(event) {
  const competition = event?.competitions?.[0];
  if (!competition) return null;
  const home = (competition.competitors || []).find((c) => c.homeAway === 'home');
  const away = (competition.competitors || []).find((c) => c.homeAway === 'away');
  if (!home?.team || !away?.team) return null;
  const odds = parseOdds(competition.odds?.[0], home, away);
  return {
    id: String(event.id),
    home: home.team.displayName || home.team.name,
    away: away.team.displayName || away.team.name,
    kickoff: new Date(event.date).toISOString(),
    league: event.season?.slug || competition.altGameNote || 'Football',
    homeLogo: home.team.logo || null,
    awayLogo: away.team.logo || null,
    form: { home: home.form || null, away: away.form || null },
    odds: odds.decimal,
    markets: odds.markets,
  };
}

function parseOdds(block, home, away) {
  const decimal = {};
  const markets = {};
  if (!block) return { decimal, markets };
  const homeMl = moneyline(block.moneyline?.home) ?? moneyline(block.homeTeamOdds) ?? americanToDecimal(block.homeTeamOdds?.moneyLine);
  const awayMl = moneyline(block.moneyline?.away) ?? moneyline(block.awayTeamOdds) ?? americanToDecimal(block.awayTeamOdds?.moneyLine);
  const drawMl = moneyline(block.moneyline?.draw) ?? americanToDecimal(block.drawOdds?.moneyLine);
  if (homeMl) decimal.homeWin = homeMl;
  if (awayMl) decimal.awayWin = awayMl;
  if (drawMl) decimal.draw = drawMl;
  const oneXtwo = impliedFromOdds({ home: decimal.homeWin, draw: decimal.draw, away: decimal.awayWin });
  if (oneXtwo) {
    const pick = Object.entries(oneXtwo).sort((a, b) => b[1] - a[1])[0];
    markets['1x2'] = { pick: pick[0], probability: pick[1], probs: oneXtwo };
  }
  const total = Number(block.overUnder);
  if (total === 2.5) {
    const over = americanToDecimal(block.overOdds) || Number(block.overOdds);
    const under = americanToDecimal(block.underOdds) || Number(block.underOdds);
    if (over > 1) decimal.over25 = over;
    if (under > 1) decimal.under25 = under;
    const ou = impliedFromOdds({ over: decimal.over25, under: decimal.under25 });
    if (ou) {
      const pick = Object.entries(ou).sort((a, b) => b[1] - a[1])[0];
      markets.ou25 = { pick: pick[0], probability: pick[1], probs: ou };
    }
  }
  void home;
  void away;
  return { decimal, markets };
}

function moneyline(teamOdds) {
  if (!teamOdds) return null;
  const raw = teamOdds.close?.odds || teamOdds.current?.odds || teamOdds.open?.odds || teamOdds.close?.moneyLine?.american || teamOdds.moneyLine;
  if (raw == null) return null;
  return americanToDecimal(String(raw).replace('+', ''));
}

function upcomingDates(days) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    out.push(`${y}${m}${day}`);
  }
  return out;
}
