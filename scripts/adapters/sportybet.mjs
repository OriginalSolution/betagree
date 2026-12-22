import { fetchJson, mapPool, sleep } from '../lib/http.mjs';
import { impliedFromOdds, pct } from '../lib/odds.mjs';

const REGIONS = ['gh', 'ng', 'ke', 'zm'];
const MARKETS = [1, 18, 29, 10];
const PAGE_SIZE = 100;
const MAX_PAGES = 16;
const CONCURRENCY = 7;
const REQUEST_TIMEOUT_MS = 12000;
const SOFT_DEADLINE_MS = 110000;
const PAGE_RETRIES = 3;

export const sourceId = 'sportybet';
export const meta = {
  id: 'sportybet',
  name: 'SportyBet',
  category: 'bookmaker',
  weight: 1.0,
  timeoutMs: 220000,
};
export const pull = pullSportyBet;

export async function pullSportyBet() {
  const started = Date.now();
  const deadline = started + SOFT_DEADLINE_MS;
  let lastError;
  for (const region of REGIONS) {
    if (Date.now() >= deadline) break;
    try {
      const fixtures = await pullRegion(region, deadline);
      if (!fixtures.length) throw new Error(`SportyBet ${region} returned no fixtures`);
      return {
        source: sourceId,
        region,
        fixtures,
        partial: Date.now() >= deadline,
        ms: Date.now() - started,
      };
    } catch (error) {
      lastError = error;
      console.warn(`SportyBet ${region} failed: ${error.message}`);
      if (Date.now() + 2000 < deadline) await sleep(1500);
    }
  }
  if (lastError) console.warn(`SportyBet exhausted regions: ${lastError.message}`);
  return { source: sourceId, region: null, fixtures: [], partial: true, ms: Date.now() - started };
}

async function pullRegion(region, deadline) {
  const pages = [];
  const failed = [];
  for (const marketId of MARKETS) {
    if (Date.now() >= deadline) break;
    await pullMarket(region, marketId, deadline, pages, failed);
  }

  for (let round = 1; failed.length && Date.now() < deadline && round <= 4; round++) {
    await sleep(1600 * round);
    const retryJobs = failed.splice(0, failed.length);
    const retried = await mapPool(retryJobs, 3, async (job) => ({ job, book: await pullPageSafe(region, job, deadline, failed) }));
    const followUps = [];
    for (const row of retried) {
      if (!row.book) continue;
      pages.push(row.book);
      if (row.job.pageNum === 1) followUps.push(...followUpJobs(row.job, row.book));
    }
    if (followUps.length && Date.now() < deadline) {
      const rest = await mapPool(followUps, 3, (job) => pullPageSafe(region, job, deadline, failed));
      for (const book of rest) if (book) pages.push(book);
    }
  }

  const fixtures = fixturesFromPages(pages);
  if (!fixtures.length && failed.length) throw new Error(`SportyBet ${region} rate limited`);
  return fixtures;
}

async function pullMarket(region, marketId, deadline, pages, failed) {
  const jobs = [true, false].map((today) => ({ marketId, today, pageNum: 1 }));
  const firstPages = await mapPool(jobs, CONCURRENCY, (job) => pullPageSafe(region, job, deadline, failed));
  const followUps = [];
  for (let i = 0; i < jobs.length; i++) {
    const book = firstPages[i];
    if (!book) continue;
    pages.push(book);
    followUps.push(...followUpJobs(jobs[i], book));
  }
  if (followUps.length && Date.now() < deadline) {
    const rest = await mapPool(followUps, CONCURRENCY, (job) => pullPageSafe(region, job, deadline, failed));
    for (const book of rest) if (book) pages.push(book);
  }
}

function followUpJobs(job, book) {
  const events = countEvents(book);
  const total = Number(book?.data?.totalNum);
  const pageCount = Number.isFinite(total) && total > 0
    ? Math.min(MAX_PAGES, Math.ceil(total / PAGE_SIZE))
    : events >= PAGE_SIZE
      ? MAX_PAGES
      : 1;
  const followUps = [];
  for (let pageNum = 2; pageNum <= pageCount; pageNum++) {
    if (events < PAGE_SIZE && pageNum === 2 && !(Number.isFinite(total) && total > PAGE_SIZE)) break;
    followUps.push({ ...job, pageNum });
  }
  return followUps;
}

async function pullPageSafe(region, job, deadline, failed = []) {
  if (Date.now() >= deadline) return null;
  try {
    return await pullPage(region, job.marketId, job.pageNum, job.today, deadline);
  } catch (error) {
    console.warn(`SportyBet ${region} market ${job.marketId} page ${job.pageNum} failed: ${error.message}`);
    failed.push(job);
    return null;
  }
}

async function pullPage(region, marketId, pageNum, today, deadline) {
  const query = new URLSearchParams({
    sportId: 'sr:sport:1',
    marketId: String(marketId),
    pageSize: String(PAGE_SIZE),
    pageNum: String(pageNum),
  });
  if (today) query.set('todayGames', 'true');
  let lastError;
  for (let attempt = 1; attempt <= PAGE_RETRIES; attempt++) {
    if (Date.now() >= deadline) throw lastError || new Error('SportyBet soft deadline reached');
    try {
      const book = await fetchJson(`https://www.sportybet.com/api/${region}/factsCenter/pcUpcomingEvents?${query}`, {
        headers: {
          Origin: 'https://www.sportybet.com',
          Referer: `https://www.sportybet.com/${region}/sport/football`,
        },
        timeoutMs: REQUEST_TIMEOUT_MS,
        retries: 0,
      });
      const biz = Number(book?.bizCode);
      if (biz === 19411) {
        throw Object.assign(new Error(`SportyBet ${region} rate limited`), { rateLimited: true });
      }
      if (book?.bizCode && biz !== 10000) {
        throw new Error(`SportyBet ${region} bizCode ${book.bizCode}`);
      }
      return book;
    } catch (error) {
      lastError = error;
      const wait = error.rateLimited ? 800 * attempt : 250 * attempt;
      if (attempt < PAGE_RETRIES && Date.now() + wait < deadline) await sleep(wait);
    }
  }
  throw lastError || new Error(`SportyBet ${region} market ${marketId} page ${pageNum} failed`);
}

export function fixturesFromPages(pages) {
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

export function applyMarkets(row, markets) {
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
    if (id === '10') {
      const dc1X = outcome(market, /home or draw|1x/i);
      const dc12 = outcome(market, /home or away|12/i);
      const dcX2 = outcome(market, /draw or away|x2/i);
      Object.assign(row.odds, {
        dc1X: dc1X?.odds ?? row.odds.dc1X,
        dc12: dc12?.odds ?? row.odds.dc12,
        dcX2: dcX2?.odds ?? row.odds.dcX2,
      });
    }
  }
  row.implied = {
    '1x2': row.markets['1x2']?.probs || null,
    ou25: row.markets.ou25?.probs || null,
    btts: row.markets.btts?.probs || null,
  };
}

function countEvents(book) {
  return (book?.data?.tournaments || []).reduce((sum, tournament) => sum + (tournament.events || []).length, 0);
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
