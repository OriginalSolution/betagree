import { fetchRemote } from '../lib/remote.mjs';
import { fixture, parseIso, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'betmines', name: 'BetMines', category: 'statistical model', weight: 1.15 };
export const sourceId = meta.id;

export async function pull() {
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 2 * 86400000);
  const url = `https://api.betmines.com/betmines/v1/fixtures/web?dateFormat=extended&platform=website&from=${from.toISOString()}&to=${to.toISOString()}`;
  const raw = await fetchRemote(url, { headers: { Accept: 'application/json', Origin: 'https://betmines.com', Referer: 'https://betmines.com/' } });
  const data = JSON.parse(raw);
  const rows = Array.isArray(data) ? data : data.fixtures || data.data || data.items || [];
  const fixtures = rows.map(parseFixture).filter(Boolean);
  if (!fixtures.length) throw new Error('BetMines returned no fixtures');
  return { source: meta.id, fixtures };
}

export { pull as default };

function parseFixture(row) {
  const home = row.homeTeam?.name || row.home?.name || row.homeName || row.home_team || row.localTeam;
  const away = row.awayTeam?.name || row.away?.name || row.awayName || row.away_team || row.visitorTeam;
  const kickoff = parseIso(row.date || row.kickoff || row.startDate || row.fixtureDate || row.time);
  const pred = row.predictions || row.prediction || row.probabilities || row.stats || row;
  const one = probs1x2(
    pred.homeWinProbability ?? pred.probHome ?? pred.homeProb ?? pred['1'] ?? pred.home,
    pred.drawProbability ?? pred.probDraw ?? pred.drawProb ?? pred.X ?? pred.draw,
    pred.awayWinProbability ?? pred.probAway ?? pred.awayProb ?? pred['2'] ?? pred.away,
  );
  const markets = {};
  if (one) markets['1x2'] = one;
  const over = Number(pred.over25Probability ?? pred.over25 ?? pred.probabilityOver25);
  if (Number.isFinite(over)) {
    const p = over > 1 ? over / 100 : over;
    markets.ou25 = { pick: p >= 0.5 ? 'over' : 'under', probability: p >= 0.5 ? p : 1 - p, probs: { over: p, under: 1 - p } };
  }
  const btts = Number(pred.bttsProbability ?? pred.btts ?? pred.probabilityBtts);
  if (Number.isFinite(btts)) {
    const p = btts > 1 ? btts / 100 : btts;
    markets.btts = { pick: p >= 0.5 ? 'yes' : 'no', probability: p >= 0.5 ? p : 1 - p, probs: { yes: p, no: 1 - p } };
  }
  return fixture(home, away, kickoff, markets, { league: row.league?.name || row.leagueName || null });
}
