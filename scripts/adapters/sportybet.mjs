import { fetchJson, mapPool, sleep } from '../lib/http.mjs';
import { applyVigGate, impliedFromOdds, pct } from '../lib/odds.mjs';

const REGIONS = ['gh', 'ng', 'ke', 'zm'];
const MARKETS = [1, 10, 18, 29];
const PAGE_SIZE = 100;
const MAX_PAGES = 16;
const CONCURRENCY = 7;
const REQUEST_TIMEOUT_MS = 12000;
const SOFT_DEADLINE_MS = 110000;
const PAGE_RETRIES = 3;

/** SportyBet Double Chance outcome IDs verified against booked codes on 22 Dec 2026. */
export const DC_OUTCOME_IDS = { dc1x: '9', dc12: '10', dcX2: '11' };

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
          outcomeIds: {},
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
  row.outcomeIds = row.outcomeIds || {};
  for (const market of markets) {
    const id = String(market.id);
    if (id === '1') {
      const home = outcome(market, /^home$/i, '1');
      const draw = outcome(market, /^draw$/i, '2');
      const away = outcome(market, /^away$/i, '3');
      Object.assign(row.odds, { homeWin: home?.odds ?? row.odds.homeWin, draw: draw?.odds ?? row.odds.draw, awayWin: away?.odds ?? row.odds.awayWin });
      Object.assign(row.outcomeIds, {
        homeWin: home?.outcomeId ?? row.outcomeIds.homeWin,
        draw: draw?.outcomeId ?? row.outcomeIds.draw,
        awayWin: away?.outcomeId ?? row.outcomeIds.awayWin,
      });
      const probs = {
        home: home?.probability ?? null,
        draw: draw?.probability ?? null,
        away: away?.probability ?? null,
      };
      row.markets['1x2'] = marketFromProbs(probs, impliedFromOdds({ home: row.odds.homeWin, draw: row.odds.draw, away: row.odds.awayWin }));
    }
    if (id === '10') {
      const dc = parseDoubleChanceMarket(market);
      Object.assign(row.odds, {
        dc1x: dc.dc1x?.odds ?? row.odds.dc1x,
        dc12: dc.dc12?.odds ?? row.odds.dc12,
        dcX2: dc.dcX2?.odds ?? row.odds.dcX2,
      });
      Object.assign(row.outcomeIds, {
        dc1x: dc.dc1x?.outcomeId ?? row.outcomeIds.dc1x ?? DC_OUTCOME_IDS.dc1x,
        dc12: dc.dc12?.outcomeId ?? row.outcomeIds.dc12 ?? DC_OUTCOME_IDS.dc12,
        dcX2: dc.dcX2?.outcomeId ?? row.outcomeIds.dcX2 ?? DC_OUTCOME_IDS.dcX2,
      });
      row.markets.dc = marketFromProbs(
        { dc1x: dc.dc1x?.probability ?? null, dc12: dc.dc12?.probability ?? null, dcX2: dc.dcX2?.probability ?? null },
        impliedFromOdds({ dc1x: row.odds.dc1x, dc12: row.odds.dc12, dcX2: row.odds.dcX2 }),
      );
    }
    if (id === '18' && /total=2\.5/.test(String(market.specifier || ''))) {
      const over = outcome(market, /^over/i, '12');
      const under = outcome(market, /^under/i, '13');
      Object.assign(row.odds, { over25: over?.odds ?? row.odds.over25, under25: under?.odds ?? row.odds.under25 });
      Object.assign(row.outcomeIds, {
        over25: over?.outcomeId ?? row.outcomeIds.over25,
        under25: under?.outcomeId ?? row.outcomeIds.under25,
      });
      row.markets.ou25 = marketFromProbs(
        { over: over?.probability ?? null, under: under?.probability ?? null },
        impliedFromOdds({ over: row.odds.over25, under: row.odds.under25 }),
      );
    }
    if (id === '29') {
      const yes = outcome(market, /yes|gg/i, '74');
      const no = outcome(market, /no|ng/i, '76');
      Object.assign(row.odds, { bttsYes: yes?.odds ?? row.odds.bttsYes, bttsNo: no?.odds ?? row.odds.bttsNo });
      Object.assign(row.outcomeIds, {
        bttsYes: yes?.outcomeId ?? row.outcomeIds.bttsYes,
        bttsNo: no?.outcomeId ?? row.outcomeIds.bttsNo,
      });
      row.markets.btts = marketFromProbs(
        { yes: yes?.probability ?? null, no: no?.probability ?? null },
        impliedFromOdds({ yes: row.odds.bttsYes, no: row.odds.bttsNo }),
      );
    }
  }
  const gated = applyVigGate(row);
  row.vig1x2Pct = gated.vig1x2Pct;
  row.highVig = gated.highVig;
  row.sharp1x2 = gated.sharp1x2;
  row.fair1x2 = gated.fair1x2;
  row.fairDc = gated.fairDc;
  row.dcVigPct = gated.dcVigPct;
  row.implied = {
    '1x2': row.fair1x2 || row.markets['1x2']?.probs || null,
    ou25: row.markets.ou25?.probs || null,
    btts: row.markets.btts?.probs || null,
    dc: row.fairDc || row.markets.dc?.probs || null,
  };
}

export function parseDoubleChanceMarket(market) {
  return {
    dc1x: outcome(market, /^(1x|home\s*or\s*draw|home\/draw)$/i, DC_OUTCOME_IDS.dc1x),
    dc12: outcome(market, /^(12|home\s*or\s*away|home\/away)$/i, DC_OUTCOME_IDS.dc12),
    dcX2: outcome(market, /^(x2|draw\s*or\s*away|away\s*or\s*draw|draw\/away)$/i, DC_OUTCOME_IDS.dcX2),
  };
}

function countEvents(book) {
  return (book?.data?.tournaments || []).reduce((sum, tournament) => sum + (tournament.events || []).length, 0);
}

function outcome(market, re, preferredId) {
  const outcomes = market?.outcomes || [];
  const found = (preferredId && outcomes.find((item) => String(item.id) === String(preferredId)))
    || outcomes.find((item) => re.test(String(item.desc || item.name || '')));
  if (!found) return null;
  const odds = Number(found.odds);
  const probability = pct(found.probability);
  return {
    odds: Number.isFinite(odds) ? odds : null,
    probability: Number.isFinite(probability) ? probability : null,
    outcomeId: found.id != null ? String(found.id) : (preferredId || null),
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
