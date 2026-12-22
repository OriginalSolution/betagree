import { fetchJson, sleep } from '../lib/http.mjs';
import { impliedFromOdds, pct } from '../lib/odds.mjs';

const REGIONS = ['gh', 'ng', 'ke', 'zm'];
const MARKETS = [1, 18, 29];

export const sourceId = 'sportybet';
export const meta = {
  id: 'sportybet',
  name: 'SportyBet',
  category: 'bookmaker',
  weight: 1.0,
};
export const pull = pullSportyBet;


export async function pullSportyBet() {
  let lastError;
  for (const region of REGIONS) {
    try {
      const fixtures = await pullRegion(region);
      if (!fixtures.length) throw new Error(`SportyBet ${region} returned no fixtures`);
      return { source: sourceId, region, fixtures };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Every SportyBet region failed');
}

async function pullRegion(region) {
  const pages = [];
  for (const marketId of MARKETS) {
    pages.push(...(await pullMarketPages(region, marketId, true)));
    pages.push(...(await pullMarketPages(region, marketId, false)));
  }
  const byId = new Map();
  for (const book of pages) {
    for (const tournament of book?.data?.tournaments || []) {
      for (const event of tournament.events || []) {
        if (!event.eventId) continue;
        const row = byId.get(event.eventId) || {
          id: event.eventId,
          home: event.homeTeamName,
          away: event.awayTeamName,
          kickoff: new Date(Number(event.estimateStartTime)).toISOString(),
          league: tournament.name || event.sport?.category?.tournament?.name || 'Football',
          homeLogo: event.homeTeamIcon || null,
          awayLogo: event.awayTeamIcon || null,
          odds: {},
          implied: {},
          markets: {},
        };
        applyMarkets(row, event.markets || []);
        byId.set(event.eventId, row);
      }
    }
  }
  const cutoff = Date.now() - 36e5;
  return [...byId.values()]
    .filter((row) => Date.parse(row.kickoff) > cutoff && row.home && row.away)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

async function pullMarketPages(region, marketId, today) {
  const books = [];
  let emptyStreak = 0;
  let sawEvents = false;
  for (let pageNum = 1; pageNum <= 12; pageNum++) {
    const book = await pullPage(region, marketId, pageNum, today);
    const events = (book?.data?.tournaments || []).reduce((sum, t) => sum + (t.events || []).length, 0);
    if (!book || events === 0) {
      emptyStreak++;
      if (sawEvents && emptyStreak >= 2) break;
      if (!sawEvents && pageNum >= 4) break;
      continue;
    }
    emptyStreak = 0;
    sawEvents = true;
    books.push(book);
    if (events < 100) break;
    await sleep(280);
  }
  return books;
}

async function pullPage(region, marketId, pageNum, today) {
  const query = new URLSearchParams({
    sportId: 'sr:sport:1',
    marketId: String(marketId),
    pageSize: '100',
    pageNum: String(pageNum),
  });
  if (today) query.set('todayGames', 'true');
  const regions = [region, ...REGIONS.filter((item) => item !== region)];
  let lastError;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const tryRegion = regions[(attempt - 1) % regions.length];
    try {
      const book = await fetchJson(`https://www.sportybet.com/api/${tryRegion}/factsCenter/pcUpcomingEvents?${query}`, {
        headers: {
          Origin: 'https://www.sportybet.com',
          Referer: `https://www.sportybet.com/${tryRegion}/sport/football`,
        },
        timeoutMs: 20000,
        retries: 0,
      });
      if (book?.bizCode && Number(book.bizCode) !== 10000) {
        throw new Error(`SportyBet ${tryRegion} bizCode ${book.bizCode}`);
      }
      return book;
    } catch (error) {
      lastError = error;
      await sleep(400 * attempt);
    }
  }
  console.warn(`SportyBet ${region} market ${marketId} page ${pageNum} failed: ${lastError?.message}`);
  return null;
}

function applyMarkets(row, markets) {
  for (const market of markets) {
    const id = String(market.id);
    if (id === '1') {
      const home = outcome(market, /^home$/i);
      const draw = outcome(market, /^draw$/i);
      const away = outcome(market, /^away$/i);
      Object.assign(row.odds, { homeWin: home?.odds ?? row.odds.homeWin, draw: draw?.odds ?? row.odds.draw, awayWin: away?.odds ?? row.odds.awayWin });
      const probs = {
        home: home?.probability ?? null,
        draw: draw?.probability ?? null,
        away: away?.probability ?? null,
      };
      row.markets['1x2'] = marketFromProbs(probs, impliedFromOdds({ home: row.odds.homeWin, draw: row.odds.draw, away: row.odds.awayWin }));
    }
    if (id === '18' && /total=2\.5/.test(String(market.specifier || ''))) {
      const over = outcome(market, /^over/i);
      const under = outcome(market, /^under/i);
      Object.assign(row.odds, { over25: over?.odds ?? row.odds.over25, under25: under?.odds ?? row.odds.under25 });
      row.markets.ou25 = marketFromProbs(
        { over: over?.probability ?? null, under: under?.probability ?? null },
        impliedFromOdds({ over: row.odds.over25, under: row.odds.under25 }),
      );
    }
    if (id === '29') {
      const yes = outcome(market, /yes|gg/i);
      const no = outcome(market, /no|ng/i);
      Object.assign(row.odds, { bttsYes: yes?.odds ?? row.odds.bttsYes, bttsNo: no?.odds ?? row.odds.bttsNo });
      row.markets.btts = marketFromProbs(
        { yes: yes?.probability ?? null, no: no?.probability ?? null },
        impliedFromOdds({ yes: row.odds.bttsYes, no: row.odds.bttsNo }),
      );
    }
  }
  row.implied = {
    '1x2': row.markets['1x2']?.probs || null,
    ou25: row.markets.ou25?.probs || null,
    btts: row.markets.btts?.probs || null,
  };
}

function outcome(market, re) {
  const found = (market?.outcomes || []).find((item) => re.test(String(item.desc)));
  if (!found) return null;
  const odds = Number(found.odds);
  const probability = pct(found.probability);
  return {
    odds: Number.isFinite(odds) ? odds : null,
    probability: Number.isFinite(probability) ? probability : null,
  };
}

function marketFromProbs(probs, fallback) {
  const cleaned = {};
  let any = false;
  for (const [key, value] of Object.entries(probs)) {
    if (Number.isFinite(value)) {
      cleaned[key] = value;
      any = true;
    }
  }
  const finalProbs = any ? cleaned : fallback;
  if (!finalProbs) return null;
  const pick = Object.entries(finalProbs).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs: finalProbs };
}
