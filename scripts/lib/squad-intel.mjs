import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fetchJson, fetchText, mapPool } from './http.mjs';
import { matchFixture } from './match.mjs';
import { normalizeTeam, teamSimilarity, withinKickoffWindow } from './normalize.mjs';
import { decodeHtml, stripTags } from './http.mjs';
import {
  computeFormDna,
  emptyFormDna,
  formDnaFrom365Results,
  formDnaFromEspnSchedule,
  isCupOrFriendly,
} from './form-dna.mjs';

export const SQUAD_TIMEOUT_MS = 6000;
export const SQUAD_CONCURRENCY = 8;
export const FORM_CACHE_MS = 6 * 36e5;
export const BASELINE_CACHE_MS = 12 * 36e5;
export const CACHE_PATH = 'public/data/rotation-baselines.json';

const SCORES_QS = 'appTypeId=5&langId=1';
const SG_INDEX = 'https://www.sportsgambler.com/injuries/football/';
const RW_LEAGUES = ['', 'BUND', 'LIGA', 'SERI', 'FRAN', 'UCL', 'MLS', 'LMX'];
const DEFENDER_RE = /\b(defender|centre back|center back|full back|wing back|cb|lb|rb|dc|dl|dr)\b/i;
const ATTACKER_RE = /\b(attacker|forward|striker|winger|centre forward|cf|st|fw)\b/i;

export async function collectSquadIntel(matches, { cachePath = CACHE_PATH, now = Date.now() } = {}) {
  const started = Date.now();
  const stats = {
    scores365Matched: 0,
    scores365Games: 0,
    sportsGamblerTeams: 0,
    rotowireMatches: 0,
    espnConfirmed: 0,
    formTeams: 0,
    rotationTeams: 0,
    sources: {},
  };
  const cache = await loadCache(cachePath);
  const dates = uniqueDates(matches, now);
  console.log(`Squad intel: collecting ${dates.length} dates for ${matches.length} fixtures`);

  const [scoreboards, injuries, rotowire, espnBoards] = await Promise.all([
    pull365Scoreboards(dates, stats),
    pullSportsGamblerInjuries(stats),
    pullRotoWireLineups(stats),
    pullEspnScoreboards(dates, stats),
  ]);

  const mapped = mapScoreboard(matches, scoreboards);
  stats.scores365Matched = mapped.filter((row) => row.game).length;
  console.log(`Squad intel: 365 matched ${stats.scores365Matched}/${matches.length}, SG teams ${stats.sportsGamblerTeams}, RW ${stats.rotowireMatches}`);

  const detailIds = prioritizeGameDetails(mapped, now);
  const details = await fetch365Games(detailIds, stats);
  stats.scores365Games = details.size;

  const teamIds = uniqueTeamIds(mapped);
  console.log(`Squad intel: fetching form/baselines for ${teamIds.length} teams`);
  await fillTeamCaches(teamIds, cache, now, stats);

  const espnMapped = mapEspnBoard(matches, espnBoards);
  await fillEspnForm(espnMapped, cache, now, stats);
  await fillEspnConfirmed(espnMapped, details, now, stats);

  const intelMatches = matches.map((match) => attachMatchIntel(match, {
    mapped: mapped.find((row) => row.match.id === match.id),
    details,
    injuries,
    rotowire,
    espn: espnMapped.find((row) => row.match.id === match.id),
    cache,
  }));

  await saveCache(cachePath, cache);
  stats.ms = Date.now() - started;
  stats.formTeams = Object.values(cache.teams || {}).filter((row) => row.form?.played).length;
  return { matches: intelMatches, stats, cache };
}

export function parseSportsGamblerInjuries(html) {
  const teams = [];
  const blocks = String(html || '').split(/<div class="injury-block"/i).slice(1);
  for (const block of blocks) {
    const title = decodeHtml(stripTags(block.match(/class="injuries-title"[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || ''));
    if (!title) continue;
    const players = [];
    const rows = block.split(/<div class="inj-row"/i).slice(1);
    for (const row of rows) {
      const type = row.match(/class="inj-type ([^"]+)"/i)?.[1] || '';
      const name = innerClass(row, 'inj-player');
      if (!name || name.toLowerCase() === 'name') continue;
      const status = type.includes('redcard') ? 'suspended' : type.includes('questionmark') ? 'doubtful' : 'out';
      players.push({
        name,
        position: innerClass(row, 'inj-position') || null,
        apps: numOrNull(innerClass(row, 'inj-game')),
        goals: numOrNull(innerClass(row, 'inj-goals')),
        assists: numOrNull(innerClass(row, 'inj-assist')),
        reason: innerClass(row, 'inj-info') || null,
        expectedReturn: innerClass(row, 'inj-return') || null,
        status,
        source: 'sportsgambler',
      });
    }
    teams.push({ team: title, players });
  }
  return teams;
}

export function parseRotoWireLineups(html) {
  const matches = [];
  const boxes = String(html || '').split(/class="lineup__box"/i).slice(1);
  for (const box of boxes) {
    const home = decodeHtml(stripTags(box.match(/lineup__mteam is-home[^>]*>([\s\S]*?)<span/i)?.[1] || ''));
    const away = decodeHtml(stripTags(box.match(/lineup__mteam is-visit[^>]*>([\s\S]*?)<span/i)?.[1] || ''));
    if (!home || !away) continue;
    matches.push({
      home,
      away,
      homeXi: parseRotoList(box, 'is-home'),
      awayXi: parseRotoList(box, 'is-visit'),
      homeNews: parseRotoNews(box, 'is-home'),
      awayNews: parseRotoNews(box, 'is-visit'),
    });
  }
  return matches;
}

export function parse365Game(payload) {
  const game = payload?.game || payload;
  if (!game) return null;
  const names = new Map((game.members || []).map((row) => [row.id, row]));
  return {
    id: game.id,
    competition: game.competitionDisplayName || '',
    kickoff: game.startTime,
    home: parse365Side(game.homeCompetitor, names),
    away: parse365Side(game.awayCompetitor, names),
    cup: isCupOrFriendly(game.competitionDisplayName),
  };
}

export function rotationFromXi(xi, regulars) {
  const core = regulars || [];
  if (!core.length || !xi?.length) return null;
  const xiNames = new Set(xi.map((row) => normalizePlayer(row.name || row)));
  const xiIds = new Set(xi.map((row) => String(row.id || '')).filter(Boolean));
  let kept = 0;
  for (const player of core) {
    if ((player.id && xiIds.has(String(player.id))) || xiNames.has(normalizePlayer(player.name))) kept += 1;
  }
  return {
    core: core.length,
    kept,
    rested: Math.max(0, core.length - kept),
    ratio: core.length ? Math.round((kept / core.length) * 1000) / 1000 : null,
  };
}

export function regularsFromBaselines(baselines) {
  const starts = new Map();
  for (const xi of baselines || []) {
    for (const player of xi || []) {
      const key = String(player.id || normalizePlayer(player.name));
      if (!key) continue;
      const row = starts.get(key) || { id: player.id || null, name: player.name, starts: 0 };
      row.starts += 1;
      starts.set(key, row);
    }
  }
  const games = (baselines || []).length;
  const minStarts = games >= 4 ? 3 : games >= 2 ? 2 : 1;
  return [...starts.values()].filter((row) => row.starts >= minStarts);
}

function attachMatchIntel(match, { mapped, details, injuries, rotowire, espn, cache }) {
  const game = mapped?.game ? details.get(mapped.game.id) : null;
  const parsed = game ? parse365Game(game) : null;
  const senior = !isYouthOrWomen(match);
  const sgHome = senior ? findTeamNews(injuries, match.home) : [];
  const sgAway = senior ? findTeamNews(injuries, match.away) : [];
  const rw = senior ? findRotoWire(rotowire, match) : null;
  const homeCache = mapped?.game ? cache.teams?.[`365:${mapped.game.homeId}`] : findCacheByName(cache, match.home);
  const awayCache = mapped?.game ? cache.teams?.[`365:${mapped.game.awayId}`] : findCacheByName(cache, match.away);
  const espnHome = espn?.homeXi || [];
  const espnAway = espn?.awayXi || [];

  const home = mergeSideNews({
    team: match.home,
    parsed: parsed?.home,
    sg: sgHome,
    rwXi: rw?.homeXi,
    rwNews: rw?.homeNews,
    espnXi: espnHome,
    cache: homeCache,
    cup: parsed?.cup || isCupOrFriendly(match.league),
  });
  const away = mergeSideNews({
    team: match.away,
    parsed: parsed?.away,
    sg: sgAway,
    rwXi: rw?.awayXi,
    rwNews: rw?.awayNews,
    espnXi: espnAway,
    cache: awayCache,
    cup: parsed?.cup || isCupOrFriendly(match.league),
  });

  const homeForm = homeCache?.form?.played ? homeCache.form : emptyFormDna(null);
  const awayForm = awayCache?.form?.played ? awayCache.form : emptyFormDna(null);
  const available = Boolean(
    parsed || sgHome.length || sgAway.length || rw || home.xi.length || away.xi.length || homeForm.played || awayForm.played,
  );

  return {
    ...match,
    teamNews: {
      available,
      cup: Boolean(parsed?.cup || isCupOrFriendly(match.league) || isCupOrFriendly(parsed?.competition)),
      competition: parsed?.competition || match.league,
      sources: [
        parsed ? '365scores' : null,
        sgHome.length || sgAway.length ? 'sportsgambler' : null,
        rw ? 'rotowire' : null,
        espnHome.length || espnAway.length ? 'espn' : null,
      ].filter(Boolean),
      home,
      away,
    },
    formDna: {
      available: Boolean(homeForm.played || awayForm.played),
      cup: isCupOrFriendly(match.league) || Boolean(parsed?.cup),
      home: homeForm,
      away: awayForm,
    },
  };
}

function mergeSideNews({ team, parsed, sg, rwXi, rwNews, espnXi, cache, cup }) {
  const missing = [...(parsed?.missing || [])];
  for (const row of sg || []) missing.push(row);
  for (const row of rwNews || []) missing.push(row);
  const merged = dedupePlayers(missing);
  const out = merged.filter((row) => row.status === 'out');
  const doubtful = merged.filter((row) => row.status === 'doubtful');
  const suspended = merged.filter((row) => row.status === 'suspended');
  const xi = (parsed?.xi?.length ? parsed.xi : null)
    || (rwXi?.length ? rwXi : null)
    || (espnXi?.length ? espnXi : [])
    || [];
  const xiStatus = parsed?.xiStatus
    || (rwXi?.length ? (rwXi.status || 'predicted') : null)
    || (espnXi?.length ? 'confirmed' : null);
  const rotationNeeded = cup || xiStatus === 'confirmed' || xiStatus === 'predicted';
  const rotation = rotationNeeded ? rotationFromXi(xi, cache?.regulars || []) : null;
  const topScorer = topScorerName(sg);
  return {
    team,
    out,
    doubtful,
    suspended,
    missingDefenders: [...out, ...suspended].filter(isDefender).length,
    missingAttackers: [...out, ...suspended].filter(isAttacker).length,
    topScorerOut: Boolean(topScorer && [...out, ...suspended].some((row) => samePlayer(row.name, topScorer))),
    xiStatus,
    formation: parsed?.formation || null,
    xi,
    rotation,
  };
}

async function pull365Scoreboards(dates, stats) {
  const games = [];
  await mapPool(dates, 4, async (date) => {
    const [day, month, year] = date.split('-').reverse();
    const stamp = `${day}/${month}/${year}`;
    try {
      const payload = await fetchJson(
        `https://webws.365scores.com/web/games/allscores/?${SCORES_QS}&timezoneName=UTC&userCountryId=1&sports=1&startDate=${stamp}&endDate=${stamp}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 1 },
      );
      for (const game of payload.games || []) {
        games.push({
          id: game.id,
          home: game.homeCompetitor?.name,
          away: game.awayCompetitor?.name,
          homeId: game.homeCompetitor?.id,
          awayId: game.awayCompetitor?.id,
          kickoff: game.startTime,
          competition: game.competitionDisplayName,
          hasMissingPlayers: Boolean(game.hasMissingPlayers),
          hasLineups: Boolean(game.hasLineups),
        });
      }
      stats.sources.scores365 = { ok: true, games: (stats.sources.scores365?.games || 0) + (payload.games || []).length };
    } catch (error) {
      stats.sources.scores365 = { ok: false, error: error.message };
    }
  });
  return games;
}

async function pullSportsGamblerInjuries(stats) {
  const teams = [];
  try {
    const index = await fetchText(SG_INDEX, { timeoutMs: SQUAD_TIMEOUT_MS, retries: 1 });
    const slugs = [...new Set([...index.matchAll(/href="(\/injuries\/football\/[^"]+)"/g)].map((row) => row[1]))];
    const pages = slugs.length ? slugs : ['/injuries/football/england-premier-league/'];
    await mapPool(pages, 6, async (slug) => {
      try {
        const html = await fetchText(`https://www.sportsgambler.com${slug}`, { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 });
        teams.push(...parseSportsGamblerInjuries(html));
      } catch {
        // Keep other leagues if one page fails.
      }
    });
    stats.sportsGamblerTeams = teams.length;
    stats.sources.sportsgambler = { ok: teams.length > 0, teams: teams.length };
  } catch (error) {
    stats.sources.sportsgambler = { ok: false, error: error.message };
  }
  return teams;
}

async function pullRotoWireLineups(stats) {
  const matches = [];
  await mapPool(RW_LEAGUES, 4, async (league) => {
    try {
      const url = league
        ? `https://www.rotowire.com/soccer/lineups.php?league=${league}`
        : 'https://www.rotowire.com/soccer/lineups.php';
      const html = await fetchText(url, { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 });
      matches.push(...parseRotoWireLineups(html));
    } catch {
      // League pages fail independently.
    }
  });
  stats.rotowireMatches = matches.length;
  stats.sources.rotowire = { ok: matches.length > 0, matches: matches.length };
  return matches;
}

async function pullEspnScoreboards(dates, stats) {
  const events = [];
  await mapPool(dates, 3, async (date) => {
    try {
      const stamp = date.replaceAll('-', '');
      const payload = await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${stamp}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      for (const event of payload.events || []) {
        const competitors = event.competitions?.[0]?.competitors || [];
        const home = competitors.find((row) => row.homeAway === 'home');
        const away = competitors.find((row) => row.homeAway === 'away');
        events.push({
          id: event.id,
          home: home?.team?.displayName || event.name,
          away: away?.team?.displayName || '',
          homeId: home?.team?.id,
          awayId: away?.team?.id,
          kickoff: event.date,
          league: event.league?.name || event.competitions?.[0]?.altGameNote || '',
        });
      }
    } catch (error) {
      stats.sources.espn = { ok: false, error: error.message };
    }
  });
  if (!stats.sources.espn) stats.sources.espn = { ok: events.length > 0, events: events.length };
  return events;
}

function mapScoreboard(matches, games) {
  return (matches || []).map((match) => {
    const hit = matchFixture(match, games, { threshold: 0.74, windowHours: 3 }) || looseFixtureMatch(match, games);
    return { match, game: hit?.candidate || null };
  });
}

function mapEspnBoard(matches, events) {
  return (matches || []).map((match) => {
    const hit = matchFixture(match, events, { threshold: 0.74, windowHours: 3 }) || looseFixtureMatch(match, events);
    return { match, event: hit?.candidate || null, homeXi: [], awayXi: [] };
  });
}

function looseFixtureMatch(match, candidates) {
  let best = null;
  for (const candidate of candidates || []) {
    if (!withinKickoffWindow(match.kickoff, candidate.kickoff, 3)) continue;
    const home = teamSimilarity(match.home, candidate.home);
    const away = teamSimilarity(match.away, candidate.away);
    if (home < 0.48 || away < 0.48) continue;
    if (Math.max(home, away) < 0.84) continue;
    const score = (home + away) / 2;
    if (score < 0.66) continue;
    if (!best || score > best.score) best = { candidate, score };
  }
  return best;
}

function prioritizeGameDetails(mapped, now) {
  return mapped
    .filter((row) => row.game)
    .map((row) => {
      const kickoff = Date.parse(row.match.kickoff);
      const hours = Number.isFinite(kickoff) ? (kickoff - now) / 36e5 : 99;
      const high = (row.match.top?.sources || 0) >= 2 && (row.match.top?.agreement || 0) >= 0.65;
      const cup = isCupOrFriendly(row.match.league) || isCupOrFriendly(row.game.competition);
      const useful = row.game.hasMissingPlayers || row.game.hasLineups || cup || high || hours <= 36;
      const rank = (hours <= 6 ? 50 : 0) + (cup ? 20 : 0) + (high ? 10 : 0) + (row.game.hasLineups ? 8 : 0) + (row.game.hasMissingPlayers ? 6 : 0) - Math.max(hours, 0);
      return { id: row.game.id, useful, rank };
    })
    .filter((row) => row.useful)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 220)
    .map((row) => row.id);
}

async function fetch365Games(ids, stats) {
  const details = new Map();
  await mapPool(ids, SQUAD_CONCURRENCY, async (id) => {
    try {
      const payload = await fetchJson(
        `https://webws.365scores.com/web/game/?${SCORES_QS}&gameId=${id}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      details.set(id, payload);
    } catch {
      stats.sources.scores365 = { ...(stats.sources.scores365 || {}), detailErrors: (stats.sources.scores365?.detailErrors || 0) + 1 };
    }
  });
  return details;
}

async function fillTeamCaches(teamIds, cache, now, stats) {
  cache.teams = cache.teams || {};
  await mapPool(teamIds, SQUAD_CONCURRENCY, async (team) => {
    const key = `365:${team.id}`;
    const current = cache.teams[key];
    const formFresh = current?.formFetchedAt && now - Date.parse(current.formFetchedAt) < FORM_CACHE_MS && current.form?.played;
    const baselineFresh = current?.baselineFetchedAt && now - Date.parse(current.baselineFetchedAt) < BASELINE_CACHE_MS && current.regulars?.length;
    if (formFresh && (baselineFresh || !team.needBaseline)) return;
    try {
      const payload = await fetchJson(
        `https://webws.365scores.com/web/games/results/?${SCORES_QS}&competitors=${team.id}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      const form = formDnaFrom365Results(payload, team.id);
      const next = {
        ...(current || {}),
        id: team.id,
        name: team.name,
        source: '365scores',
        form,
        formFetchedAt: new Date(now).toISOString(),
      };
      if (team.needBaseline && !baselineFresh) {
        next.regulars = await buildRegulars(payload, team.id);
        next.baselineFetchedAt = new Date(now).toISOString();
        stats.rotationTeams += 1;
      }
      cache.teams[key] = next;
    } catch {
      if (!current) cache.teams[key] = { id: team.id, name: team.name, form: emptyFormDna('365scores') };
    }
  });
}

async function buildRegulars(resultsPayload, teamId) {
  const leagueGames = (resultsPayload.games || [])
    .filter((game) => !isCupOrFriendly(game.competitionDisplayName) && (game.homeCompetitor?.id === teamId || game.awayCompetitor?.id === teamId))
    .slice(0, 4);
  const baselines = [];
  await mapPool(leagueGames, 4, async (game) => {
    try {
      const payload = await fetchJson(
        `https://webws.365scores.com/web/game/?${SCORES_QS}&gameId=${game.id}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      const parsed = parse365Game(payload);
      const side = parsed?.home?.id === teamId ? parsed.home : parsed?.away;
      if (side?.xi?.length) baselines.push(side.xi);
    } catch {
      // Skip a missing baseline game.
    }
  });
  return regularsFromBaselines(baselines);
}

async function fillEspnForm(espnMapped, cache, now, stats) {
  const needed = espnMapped.filter((row) => row.event && (
    !findCacheByName(cache, row.match.home)?.form?.played
    || !findCacheByName(cache, row.match.away)?.form?.played
  ));
  const teams = [];
  for (const row of needed) {
    if (row.event.homeId) teams.push({ id: row.event.homeId, name: row.event.home });
    if (row.event.awayId) teams.push({ id: row.event.awayId, name: row.event.away });
  }
  const unique = [...new Map(teams.map((row) => [String(row.id), row])).values()].slice(0, 80);
  await mapPool(unique, 4, async (team) => {
    const key = `espn:${team.id}`;
    const current = cache.teams[key];
    if (current?.formFetchedAt && now - Date.parse(current.formFetchedAt) < FORM_CACHE_MS && current.form?.played) return;
    try {
      const payload = await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${team.id}/schedule?season=2026`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      cache.teams[key] = {
        id: team.id,
        name: team.name,
        source: 'espn',
        form: formDnaFromEspnSchedule(payload, team.id),
        formFetchedAt: new Date(now).toISOString(),
      };
    } catch {
      stats.sources.espn = { ...(stats.sources.espn || {}), formErrors: (stats.sources.espn?.formErrors || 0) + 1 };
    }
  });
}

async function fillEspnConfirmed(espnMapped, details, now, stats) {
  const soon = espnMapped.filter((row) => {
    const kickoff = Date.parse(row.match.kickoff);
    return row.event && Number.isFinite(kickoff) && kickoff - now <= 90 * 60e3 && kickoff - now >= -15 * 60e3;
  }).slice(0, 24);
  await mapPool(soon, 4, async (row) => {
    try {
      const payload = await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${row.event.id}`,
        { timeoutMs: SQUAD_TIMEOUT_MS, retries: 0 },
      );
      const rosters = payload.rosters || [];
      row.homeXi = espnStarters(rosters.find((item) => item.homeAway === 'home'));
      row.awayXi = espnStarters(rosters.find((item) => item.homeAway === 'away'));
      if (row.homeXi.length || row.awayXi.length) stats.espnConfirmed += 1;
    } catch {
      // ESPN confirmed XI is a backup only.
    }
  });
  void details;
}

function espnStarters(roster) {
  return (roster?.roster || [])
    .filter((row) => row.starter)
    .map((row) => ({
      id: row.athlete?.id || null,
      name: row.athlete?.displayName || row.athlete?.shortName,
      position: row.position?.name || row.position?.abbreviation || null,
    }))
    .filter((row) => row.name);
}

function parse365Side(competitor, names) {
  const members = competitor?.lineups?.members || [];
  const xi = [];
  const missing = [];
  for (const member of members) {
    const info = names.get(member.id) || {};
    const player = {
      id: member.id,
      name: info.name || info.shortName || `Player ${member.id}`,
      position: member.position?.name || member.formation?.name || null,
      role: member.formation?.name || null,
      status: member.status === 3
        ? (member.injury?.categoryId === 3 ? 'doubtful' : 'out')
        : member.status === 1 ? 'starting' : 'other',
      reason: member.injury?.reason || member.statusText || null,
      source: '365scores',
    };
    if (member.status === 1) xi.push(player);
    if (member.status === 3) missing.push(player);
  }
  const status = String(competitor?.lineups?.status || '');
  return {
    id: competitor?.id,
    name: competitor?.name,
    formation: competitor?.lineups?.formation || null,
    xiStatus: status === 'Confirmed' ? 'confirmed' : status === 'NotConfirmed' ? 'predicted' : (xi.length ? 'predicted' : null),
    xi,
    missing,
  };
}

function parseRotoList(box, side) {
  const list = box.match(new RegExp(`<ul class="lineup__list ${side}">([\\s\\S]*?)</ul>`, 'i'))?.[1] || '';
  const status = /is-expected/.test(list) || /Predicted Lineup/i.test(list) ? 'predicted' : /Confirmed Lineup/i.test(list) ? 'confirmed' : 'predicted';
  const xiHtml = list.split(/Injuries/i)[0] || list;
  const players = [];
  for (const chunk of xiHtml.split(/<li class="lineup__player"/i).slice(1)) {
    const name = decodeHtml(chunk.match(/title="([^"]+)"/)?.[1] || stripTags(chunk.match(/<a [^>]*>([\s\S]*?)<\/a>/)?.[1] || ''));
    const position = decodeHtml(stripTags(chunk.match(/lineup__pos[^>]*>([\s\S]*?)<\/div>/)?.[1] || ''));
    if (name) players.push({ name, position, status: 'starting' });
  }
  players.status = status;
  return players;
}

function parseRotoNews(box, side) {
  const list = box.match(new RegExp(`<ul class="lineup__list ${side}">([\\s\\S]*?)</ul>`, 'i'))?.[1] || '';
  const injurySection = list.split(/Injuries/i)[1] || '';
  const players = [];
  for (const chunk of injurySection.split(/<li class="lineup__player"/i).slice(1)) {
    const name = decodeHtml(chunk.match(/title="([^"]+)"/)?.[1] || '');
    const tag = (chunk.match(/lineup__inj[^>]*>([^<]+)/)?.[1] || '').trim().toUpperCase();
    const position = decodeHtml(stripTags(chunk.match(/lineup__pos[^>]*>([\s\S]*?)<\/div>/)?.[1] || ''));
    if (!name) continue;
    players.push({
      name,
      position,
      status: tag === 'SUS' ? 'suspended' : tag === 'QUES' ? 'doubtful' : 'out',
      reason: tag || null,
      source: 'rotowire',
    });
  }
  return players;
}

function findTeamNews(teams, name) {
  let best = null;
  for (const row of teams || []) {
    const score = teamNameScore(name, row.team);
    if (score >= 0.86 && (!best || score > best.score)) best = { score, players: row.players };
  }
  return best?.players || [];
}

function findRotoWire(rows, match) {
  let best = null;
  for (const row of rows || []) {
    const hit = matchFixture(match, [{ home: row.home, away: row.away, kickoff: match.kickoff }], { threshold: 0.74, windowHours: 24 });
    if (hit && (!best || hit.score > best.score)) best = { score: hit.score, row };
  }
  return best?.row || null;
}

function findCacheByName(cache, name) {
  let best = null;
  for (const row of Object.values(cache.teams || {})) {
    const score = teamNameScore(name, row.name);
    if (score >= 0.82 && (!best || score > best.score)) best = { score, row };
  }
  return best?.row || null;
}

function uniqueDates(matches, now) {
  const dates = new Set();
  const start = new Date(now - 12 * 36e5);
  dates.add(start.toISOString().slice(0, 10));
  dates.add(new Date(now).toISOString().slice(0, 10));
  for (const match of matches || []) {
    const day = String(match.kickoff || '').slice(0, 10);
    if (day) dates.add(day);
  }
  return [...dates].sort().slice(0, 16);
}

function uniqueTeamIds(mapped) {
  const teams = new Map();
  for (const row of mapped) {
    if (!row.game) continue;
    const cup = isCupOrFriendly(row.match.league) || isCupOrFriendly(row.game.competition);
    const high = (row.match.top?.sources || 0) >= 2 && (row.match.top?.agreement || 0) >= 0.65;
    for (const side of [
      { id: row.game.homeId, name: row.game.home },
      { id: row.game.awayId, name: row.game.away },
    ]) {
      if (!side.id) continue;
      const current = teams.get(side.id) || { ...side, needBaseline: false };
      current.needBaseline = current.needBaseline || cup || (high && row.game.hasLineups);
      teams.set(side.id, current);
    }
  }
  return [...teams.values()];
}

function dedupePlayers(rows) {
  const seen = new Map();
  for (const row of rows || []) {
    const key = normalizePlayer(row.name);
    if (!key) continue;
    const current = seen.get(key);
    if (!current || rankStatus(row.status) > rankStatus(current.status)) seen.set(key, row);
  }
  return [...seen.values()];
}

function rankStatus(status) {
  return status === 'suspended' ? 3 : status === 'out' ? 2 : status === 'doubtful' ? 1 : 0;
}

function isDefender(player) {
  return DEFENDER_RE.test(`${player.position || ''} ${player.role || ''}`) || player.position === 'D';
}

function isAttacker(player) {
  return ATTACKER_RE.test(`${player.position || ''} ${player.role || ''}`) || player.position === 'F';
}

function topScorerName(players) {
  const ranked = [...(players || [])].filter((row) => Number(row.goals) > 0).sort((a, b) => (b.goals || 0) - (a.goals || 0));
  return ranked[0]?.name || null;
}

function innerClass(html, className) {
  const re = new RegExp(`class="[^"]*${className}[^"]*"[^>]*>([\\s\\S]*?)<`, 'i');
  return decodeHtml(stripTags(html.match(re)?.[1] || ''));
}

function numOrNull(value) {
  const n = Number(String(value || '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function normalizePlayer(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function samePlayer(a, b) {
  const left = normalizePlayer(a);
  const right = normalizePlayer(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const lLast = left.split(' ').pop();
  const rLast = right.split(' ').pop();
  if (lLast && rLast && lLast.length >= 4 && rLast.length >= 4) {
    if (lLast === rLast) return true;
    if (Math.abs(lLast.length - rLast.length) <= 1 && levenshteinLite(lLast, rLast) <= 1) return true;
  }
  return false;
}

function levenshteinLite(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = i - 1;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = a[i - 1] === b[j - 1] ? last : Math.min(last, prev[j], prev[j - 1]) + 1;
      last = prev[j];
      prev[j] = next;
    }
  }
  return prev[b.length];
}

export function teamNameScore(a, b) {
  const left = normalizeTeam(a);
  const right = normalizeTeam(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const leftTokens = left.split(' ').filter(Boolean);
  const rightTokens = right.split(' ').filter(Boolean);
  if (leftTokens.includes(right) || rightTokens.includes(left)) return 0.92;
  const overlap = leftTokens.filter((token) => rightTokens.includes(token)).length;
  if (overlap) return (2 * overlap) / (leftTokens.length + rightTokens.length);
  const fuzzy = teamSimilarity(a, b);
  return fuzzy >= 0.92 ? fuzzy : 0;
}

function isYouthOrWomen(match) {
  return /\b(women|ladies|u1[789]|u2[0-3]|youth|reserves?)\b/i.test(`${match?.league || ''} ${match?.home || ''} ${match?.away || ''}`);
}

async function loadCache(cachePath) {
  try {
    return JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {
    try {
      const response = await fetch('https://betagree.com/data/rotation-baselines.json', { signal: AbortSignal.timeout(8000) });
      if (response.ok) return await response.json();
    } catch {
      // First run has no published cache yet.
    }
  }
  return { updatedAt: null, teams: {} };
}

async function saveCache(cachePath, cache) {
  await mkdir('public/data', { recursive: true });
  const teams = cache.teams || {};
  const slim = {};
  for (const [key, row] of Object.entries(teams)) {
    slim[key] = {
      id: row.id,
      name: row.name,
      source: row.source,
      form: row.form,
      formFetchedAt: row.formFetchedAt,
      regulars: row.regulars || [],
      baselineFetchedAt: row.baselineFetchedAt || null,
    };
  }
  await writeFile(cachePath, JSON.stringify({ updatedAt: new Date().toISOString(), teams: slim }));
}

export { computeFormDna };
