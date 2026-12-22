import { fetchJson } from '../lib/http.mjs';
import { americanToDecimal, impliedFromOdds } from '../lib/odds.mjs';

export const sourceId = 'pinnacle';
export const meta = {
  id: 'pinnacle',
  name: 'Pinnacle',
  category: 'bookmaker',
  weight: 0.9,
  timeoutMs: 45000,
};
export const pull = pullPinnacle;

const HEADERS = {
  Referer: 'https://www.pinnacle.com/',
  Origin: 'https://www.pinnacle.com',
};

export async function pullPinnacle() {
  const [matchups, markets] = await Promise.all([
    fetchJson('https://guest.api.arcadia.pinnacle.com/0.1/sports/29/matchups', {
      headers: HEADERS,
      timeoutMs: 25000,
      retries: 1,
    }),
    fetchJson('https://guest.api.arcadia.pinnacle.com/0.1/sports/29/markets/straight', {
      headers: HEADERS,
      timeoutMs: 25000,
      retries: 1,
    }),
  ]);
  const fixtures = fixturesFromPinnacle(matchups, markets);
  if (!fixtures.length) throw new Error('Pinnacle returned no fixtures');
  return { source: sourceId, fixtures };
}

export function fixturesFromPinnacle(matchups, markets) {
  const marketsByMatch = new Map();
  for (const market of markets || []) {
    if (!market?.matchupId) continue;
    if (!marketsByMatch.has(market.matchupId)) marketsByMatch.set(market.matchupId, []);
    marketsByMatch.get(market.matchupId).push(market);
  }

  const cutoff = Date.now() - 36e5;
  const fixtures = [];
  for (const matchup of matchups || []) {
    if (matchup?.type && matchup.type !== 'matchup') continue;
    if (matchup?.parentId) continue;
    const home = (matchup.participants || []).find((row) => row.alignment === 'home');
    const away = (matchup.participants || []).find((row) => row.alignment === 'away');
    if (!home?.name || !away?.name || !matchup.startTime) continue;
    const kickoff = new Date(matchup.startTime).toISOString();
    if (Date.parse(kickoff) <= cutoff) continue;
    const odds = parseOdds(marketsByMatch.get(matchup.id) || []);
    const marketsOut = {};
    const oneXtwo = impliedFromOdds({ home: odds.homeWin, draw: odds.draw, away: odds.awayWin });
    if (oneXtwo) {
      const pick = Object.entries(oneXtwo).sort((a, b) => b[1] - a[1])[0];
      marketsOut['1x2'] = { pick: pick[0], probability: pick[1], probs: oneXtwo };
    }
    const ou = impliedFromOdds({ over: odds.over25, under: odds.under25 });
    if (ou) {
      const pick = Object.entries(ou).sort((a, b) => b[1] - a[1])[0];
      marketsOut.ou25 = { pick: pick[0], probability: pick[1], probs: ou };
    }
    fixtures.push({
      id: String(matchup.id),
      home: home.name,
      away: away.name,
      kickoff,
      league: matchup.league?.name || 'Football',
      odds,
      markets: marketsOut,
    });
  }
  return fixtures.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

function parseOdds(markets) {
  const odds = {};
  for (const market of markets) {
    if (market.period !== 0) continue;
    if (market.type === 'moneyline' && (market.key === 's;0;m' || !market.key)) {
      for (const price of market.prices || []) {
        const decimal = americanToDecimal(price.price);
        if (!decimal) continue;
        if (price.designation === 'home') odds.homeWin = decimal;
        if (price.designation === 'draw') odds.draw = decimal;
        if (price.designation === 'away') odds.awayWin = decimal;
      }
    }
    if (market.type === 'total' && (market.key === 's;0;ou;2.5' || Number(market.prices?.[0]?.points) === 2.5)) {
      for (const price of market.prices || []) {
        const decimal = americanToDecimal(price.price);
        if (!decimal) continue;
        if (price.designation === 'over') odds.over25 = decimal;
        if (price.designation === 'under') odds.under25 = decimal;
      }
    }
  }
  return odds;
}
