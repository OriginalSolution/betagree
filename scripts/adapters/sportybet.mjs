import { fetchJson, mapPool, sleep } from '../lib/http.mjs';
import { applyVigGate, impliedFromOdds, pct } from '../lib/odds.mjs';
import { MARKETS, MARKET_IDS, SPORTY_BATCHES, marketCoverage } from '../lib/markets.mjs';
import { isSrlMatch } from '../lib/srl.mjs';

const REGIONS = ['gh', 'ng', 'ke', 'zm'];
const PAGE_SIZE = 100;
const MAX_PAGES = 16;
const CONCURRENCY = 3;
const REQUEST_TIMEOUT_MS = 18000;
const SOFT_DEADLINE_MS = 110000;
const PAGE_RETRIES = 4;
const CORE_BATCH = ['1', '10', '18', '29'];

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
      const coverage = marketCoverage(fixtures);
      console.log(
        `SportyBet ${region} markets: ${MARKET_IDS.map((id) => `${id} ${coverage.counts[id]}/${coverage.total}`).join(', ')}`,
      );
      return {
        source: sourceId,
        region,
        fixtures,
        partial: Date.now() >= deadline,
        ms: Date.now() - started,
        coverage,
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
  const batches = [CORE_BATCH, ...SPORTY_BATCHES.filter((batch) => batch.join(',') !== CORE_BATCH.join(','))];
  for (const batch of batches) {
    if (Date.now() >= deadline) break;
    await pullBatch(region, batch.join(','), deadline, pages, failed);
    if (failed.some((job) => job.rateLimited) && Date.now() + 2500 < deadline) await sleep(2200);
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

async function pullBatch(region, marketId, deadline, pages, failed) {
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
    failed.push({ ...job, rateLimited: Boolean(error.rateLimited) });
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
  const regions = [region, ...REGIONS.filter((item) => item !== region)];
  for (let attempt = 1; attempt <= PAGE_RETRIES; attempt++) {
    if (Date.now() >= deadline) throw lastError || new Error('SportyBet soft deadline reached');
    const tryRegion = regions[(attempt - 1) % regions.length];
    try {
      const book = await fetchJson(`https://www.sportybet.com/api/${tryRegion}/factsCenter/pcUpcomingEvents?${query}`, {
        headers: {
          Origin: 'https://www.sportybet.com',
          Referer: `https://www.sportybet.com/${tryRegion}/sport/football`,
        },
        timeoutMs: REQUEST_TIMEOUT_MS,
        retries: 0,
      });
      const biz = Number(book?.bizCode);
      if (biz === 19411) {
        throw Object.assign(new Error(`SportyBet ${tryRegion} rate limited`), { rateLimited: true });
      }
      if (book?.bizCode && biz !== 10000) {
        throw new Error(`SportyBet ${tryRegion} bizCode ${book.bizCode}`);
      }
      return book;
    } catch (error) {
      lastError = error;
      const wait = error.rateLimited ? 1400 * attempt : 250 * attempt;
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
        const league = tournament.name || event.sport?.category?.tournament?.name || 'Football';
        if (isSrlMatch({
          league,
          tournament: tournament.name,
          category: tournament.categoryName || event.sport?.category?.name,
          home: event.homeTeamName,
          away: event.awayTeamName,
          sport: event.sport,
        })) continue;
        const row = byId.get(event.eventId) || {
          id: event.eventId,
          home: event.homeTeamName,
          away: event.awayTeamName,
          kickoff: new Date(Number(event.estimateStartTime)).toISOString(),
          league,
          homeLogo: event.homeTeamIcon || null,
          awayLogo: event.awayTeamIcon || null,
          odds: {},
          implied: {},
          markets: {},
          outcomeIds: {},
          selections: {},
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
  row.selections = row.selections || {};
  const list = markets || [];
  if (!list.length) return row;

  for (const marketId of MARKET_IDS) {
    const spec = MARKETS[marketId];
    const market = findMarket(list, spec.sporty.marketId, spec.sporty.specifier);
    if (!market) continue;
    const parsed = {};
    const probs = {};
    const selectionOutcomes = {};
    for (const pick of spec.keys) {
      const outcomeId = spec.sporty.outcomes[pick];
      const found = outcome(market, pickRegex(marketId, pick), outcomeId);
      parsed[pick] = found;
      if (found?.odds != null) row.odds[spec.odds[pick]] = found.odds;
      if (found?.outcomeId) row.outcomeIds[spec.odds[pick]] = found.outcomeId;
      if (found?.probability != null) probs[pick] = found.probability;
      selectionOutcomes[pick] = {
        outcomeId: found?.outcomeId || outcomeId,
        odds: found?.odds ?? null,
      };
    }
    row.selections[marketId] = {
      marketId: spec.sporty.marketId,
      specifier: spec.sporty.specifier,
      outcomes: selectionOutcomes,
    };
    const fallbackOdds = Object.fromEntries(spec.keys.map((pick) => [pick, row.odds[spec.odds[pick]]]));
    row.markets[marketId] = marketFromProbs(probs, impliedFromOdds(fallbackOdds), spec.overlapping);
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
  for (const marketId of MARKET_IDS) {
    if (!row.implied[marketId] && row.markets[marketId]?.probs) row.implied[marketId] = row.markets[marketId].probs;
  }
  return row;
}

export function parseDoubleChanceMarket(market) {
  return {
    dc1x: outcome(market, /^(1x|home\s*or\s*draw|home\/draw)$/i, DC_OUTCOME_IDS.dc1x),
    dc12: outcome(market, /^(12|home\s*or\s*away|home\/away)$/i, DC_OUTCOME_IDS.dc12),
    dcX2: outcome(market, /^(x2|draw\s*or\s*away|away\s*or\s*draw|draw\/away)$/i, DC_OUTCOME_IDS.dcX2),
  };
}

function findMarket(markets, marketId, specifier) {
  const matches = markets.filter((market) => String(market.id) === String(marketId));
  if (!matches.length) return null;
  if (specifier == null) return matches.find((market) => !market.specifier) || matches[0];
  return matches.find((market) => String(market.specifier || '') === specifier)
    || matches.find((market) => String(market.specifier || '').includes(specifier))
    || null;
}

function pickRegex(marketId, pick) {
  if (pick === 'home' || pick === 'dc1x') return /home|^1x$|^1$/i;
  if (pick === 'draw') return /^draw$/i;
  if (pick === 'away' || pick === 'dcX2') return /away|^x2$|^2$/i;
  if (pick === 'dc12') return /home\s*or\s*away|^12$/i;
  if (pick === 'over' || /Over$/.test(pick) || pick.endsWith('Over')) return /^over/i;
  if (pick === 'under' || /Under$/.test(pick) || pick.endsWith('Under')) return /^under/i;
  if (pick === 'yes' || /Yes$/.test(pick)) return /yes|gg/i;
  if (pick === 'no' || /No$/.test(pick)) return /no|ng/i;
  return new RegExp(pick, 'i');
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

function marketFromProbs(probs, fallback, overlapping = false) {
  const cleaned = {};
  let any = false;
  for (const [key, value] of Object.entries(probs)) {
    if (Number.isFinite(value)) {
      cleaned[key] = value;
      any = true;
    }
  }
  let finalProbs = any ? cleaned : fallback;
  if (!finalProbs) return null;
  if (!overlapping) {
    const sum = Object.values(finalProbs).reduce((total, value) => total + (Number(value) || 0), 0);
    if (sum > 0) finalProbs = Object.fromEntries(Object.entries(finalProbs).map(([key, value]) => [key, value / sum]));
  }
  const pick = Object.entries(finalProbs).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs: finalProbs };
}
