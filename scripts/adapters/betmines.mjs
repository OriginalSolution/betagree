import {
  isoNoMs,
  betminesJson,
  ensureBetminesSession,
  currentBetminesSession,
  probeBetminesReachability,
} from '../lib/betmines-client.mjs';
import { writeBetminesSnapshot } from '../lib/betmines.mjs';
import {
  parseAdapterFixture,
  parseAdvancedTeams,
  parseFixtureInfo,
  parseFixtureRow,
  parseLeagueStats,
  parseLeaguesCatalog,
  parseSuggestedBets,
  parseTopLeagues,
  parseTrendsPayload,
  asArray,
} from '../lib/betmines-parse.mjs';
import { dedupeFixtures } from '../lib/picks.mjs';

export const meta = {
  id: 'betmines',
  name: 'BetMines',
  category: 'statistical model',
  weight: 1.15,
  timeoutMs: 180000,
};
export const sourceId = meta.id;

const TREND_MARKETS = ['O15', 'O25', 'U35', 'Wins', 'GG', 'U25'];
const ADVANCED_EVENTS = ['totalOver15', 'totalOver25', 'totalWinning', 'totalGG', 'totalUnder35'];
const INFO_LIMIT = 36;

export async function pull() {
  const snapshot = await collectBetminesSnapshot();
  await writeBetminesSnapshot(snapshot);
  const fixtures = dedupeFixtures(snapshot.adapterFixtures || []);
  if (!fixtures.length) {
    const error = new Error(snapshot.error || 'BetMines returned no fixtures');
    error.status = snapshot.blocked ? 403 : undefined;
    throw error;
  }
  return { source: meta.id, fixtures, snapshot };
}

export { pull as default };

export async function collectBetminesSnapshot({ now = new Date() } = {}) {
  const from = new Date(now);
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 7 * 86400000);
  const snapshot = {
    fetchedAt: now.toISOString(),
    reachable: false,
    blocked: false,
    premium: false,
    transport: null,
    fixtures: [],
    adapterFixtures: [],
    infoById: {},
    trends: [],
    advanced: [],
    leagueStats: [],
    leagues: [],
    topLeagues: [],
    suggested: [],
    tips: [],
    error: null,
  };

  try {
    const session = await ensureBetminesSession();
    snapshot.premium = Boolean(session.premium);
    let fixturesRaw;
    try {
      fixturesRaw = await betminesJson(
        `/fixtures/web?dateFormat=extended&platform=website&from=${isoNoMs(from)}&to=${isoNoMs(to)}`,
        { ttlMs: 20 * 60 * 1000 },
      );
    } catch (error) {
      console.warn(`BetMines week fixtures failed, retrying today: ${error.message}`);
      const todayTo = new Date(from.getTime() + 86400000);
      fixturesRaw = await betminesJson(
        `/fixtures/web?dateFormat=extended&platform=website&from=${isoNoMs(from)}&to=${isoNoMs(todayTo)}`,
        { ttlMs: 20 * 60 * 1000 },
      );
    }
    snapshot.reachable = true;
    snapshot.transport = 'live';
    const rows = asArray(fixturesRaw);
    snapshot.fixtures = rows.map((row) => parseFixtureRow(row, { allowLive: false })).filter(Boolean);
    snapshot.adapterFixtures = rows.map(parseAdapterFixture).filter(Boolean);

    await fillSoft(snapshot, 'leagueStats', async () => parseLeagueStats(await betminesJson('/leagues/stats?platform=website&event=O25', { ttlMs: 6 * 3600 * 1000 })));
    await fillSoft(snapshot, 'leagues', async () => parseLeaguesCatalog(await betminesJson('/countries/leagues?recent=false&all=true', { ttlMs: 12 * 3600 * 1000 })));
    await fillSoft(snapshot, 'topLeagues', async () => parseTopLeagues(await betminesJson('/leagues/topleagues', { ttlMs: 12 * 3600 * 1000 })));
    await fillSoft(snapshot, 'suggested', async () => {
      const daily = parseSuggestedBets(await betminesJson(`/bets?isDailyBet=true&isRiskyBet=false&from=${isoNoMs(from)}`));
      const risky = parseSuggestedBets(await betminesJson(`/bets?isDailyBet=false&isRiskyBet=true&from=${isoNoMs(from)}`)).map((row) => ({ ...row, risky: true }));
      return [...daily, ...risky];
    });

    const unixFrom = Math.floor(Math.max(now.getTime(), from.getTime()) / 1000);
    const unixTo = Math.floor(to.getTime() / 1000);
    const trends = [];
    for (const market of TREND_MARKETS) {
      await fillSoft({ trends }, 'trends', async () => parseTrendsPayload(await betminesJson(`/trends?from=${unixFrom}&to=${unixTo}&market=${market}&limit=20&page=1&topTrend=true`)), { append: trends });
    }
    snapshot.trends = trends;

    const advanced = [];
    for (const event of ADVANCED_EVENTS) {
      await fillSoft({ advanced }, 'advanced', async () => {
        const rowsForEvent = parseAdvancedTeams(await betminesJson(`/seasons/teams?platform=website&event=${event}`));
        return rowsForEvent.map((row) => ({ ...row, event }));
      }, { append: advanced });
    }
    snapshot.advanced = advanced;

    if (session.premium) {
      await fillSoft(snapshot, 'tips', async () => parseSuggestedBets(await betminesJson(`/bets?isDailyBet=true&isRiskyBet=false&from=${isoNoMs(from)}`)));
      await fillSoft(snapshot, 'premiumFilters', async () => asArray(await betminesJson(`/fixtures/advanced-filters/premium?platform=website&from=${isoNoMs(from)}&to=${isoNoMs(to)}`)));
    }

    const candidates = snapshot.fixtures
      .filter((row) => Date.parse(row.kickoff) > now.getTime() - 36e5)
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
      .slice(0, INFO_LIMIT);
    for (const row of candidates) {
      if (!row.id) continue;
      try {
        const info = parseFixtureInfo(await betminesJson(`/fixtures/info/${row.id}?includeSeasonStats=true&momentum=true`, { ttlMs: 40 * 60 * 1000 }));
        if (info) snapshot.infoById[row.id] = info;
      } catch (error) {
        console.warn(`BetMines fixture info skipped for ${row.id}: ${error.message}`);
      }
    }
  } catch (error) {
    snapshot.error = error.message;
    snapshot.blocked = Boolean(error.blocked || error.status === 403 || /cloudflare|403/i.test(error.message));
    try {
      const probe = await probeBetminesReachability();
      snapshot.reachable = probe.reachable;
      snapshot.transport = probe.transport;
    } catch {
      snapshot.reachable = false;
    }
    console.warn(`BetMines pull failed soft: ${error.message}`);
  }

  snapshot.session = { premium: Boolean(currentBetminesSession().premium), authenticated: Boolean(currentBetminesSession().token) };
  return snapshot;
}

async function fillSoft(target, key, worker, { append } = {}) {
  try {
    const value = await worker();
    if (append) append.push(...(value || []));
    else target[key] = value;
  } catch (error) {
    console.warn(`BetMines ${key} skipped: ${error.message}`);
    if (!append && target[key] == null) target[key] = [];
  }
}
