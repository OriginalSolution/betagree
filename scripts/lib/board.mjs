import { matchFixture, clusterFixtures } from './match.mjs';
import { applyVigGate, impliedFromOdds } from './odds.mjs';
import { MARKETS, ODDS_KEYS as CATALOG_ODDS_KEYS } from './markets.mjs';

export const ODDS_KEYS = CATALOG_ODDS_KEYS;

const MARKET_KEYS = {
  '1x2': Object.values(MARKETS['1x2'].odds),
  ou25: Object.values(MARKETS.ou25.odds),
  btts: Object.values(MARKETS.btts.odds),
  dc: Object.values(MARKETS.dc.odds),
};

const BOOKMAKER_ORDER = ['sportybet', 'espn', 'pinnacle'];

export function validOdds(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 1;
}

export function oddsCoverage(matches) {
  const total = matches.length;
  const count = (keys) => matches.filter((match) => keys.every((key) => validOdds(match?.odds?.[key]))).length;
  const oneXtwo = count(MARKET_KEYS['1x2']);
  const ou25 = count(MARKET_KEYS.ou25);
  const btts = count(MARKET_KEYS.btts);
  const doubleChance = count(MARKET_KEYS.dc);
  const pct = (n) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  return {
    total,
    oneXtwo,
    ou25,
    btts,
    doubleChance,
    oneXtwoPct: pct(oneXtwo),
    ou25Pct: pct(ou25),
    bttsPct: pct(btts),
    doubleChancePct: pct(doubleChance),
  };
}

export function independentSourceCount(members, adaptersById = {}) {
  const voices = new Set();
  for (const member of members || []) {
    const id = member.sourceId || member.source || member.name;
    const adapter = adaptersById[id] || {};
    voices.add(adapter.sisterGroup || member.sisterGroup || id);
  }
  return voices.size;
}

export function buildBoardAnchors({
  sporty = [],
  espn = [],
  results = {},
  adapters = [],
  previousMatches = [],
  minClusterSources = 3,
} = {}) {
  const adaptersById = Object.fromEntries((adapters || []).map((adapter) => [adapter.id, adapter]));
  const anchors = [];

  for (const row of sporty) {
    anchors.push({
      ...row,
      odds: { ...(row.odds || {}) },
      sources: { sportybet: row },
    });
  }

  for (const row of espn) {
    if (matchFixture(row, anchors)) continue;
    anchors.push(bookmakerAnchor('espn', row, anchors.length));
  }

  for (const row of results.pinnacle?.fixtures || []) {
    if (matchFixture(row, anchors)) continue;
    anchors.push(bookmakerAnchor('pinnacle', row, anchors.length));
  }

  const pool = Object.entries(results)
    .filter(([id]) => id !== 'sportybet')
    .flatMap(([id, row]) => (row.fixtures || []).map((fixture) => ({ ...fixture, sourceId: id, sisterGroup: adaptersById[id]?.sisterGroup || fixture.sisterGroup || null })));

  const unmatched = pool.filter((fixture) => fixture.home && fixture.away && !matchFixture(fixture, anchors));
  const clusters = clusterFixtures(unmatched);
  const sportyEmpty = !sporty.length;
  let anchorKind = sporty.length ? 'sportybet' : espn.length ? 'espn' : 'cluster';

  for (const cluster of clusters) {
    const candidate = clusterAnchor(cluster);
    if (!candidate.home || !candidate.away || !candidate.kickoff) continue;
    if (matchFixture(candidate, anchors)) continue;
    const voices = independentSourceCount(cluster.members, adaptersById);
    if (!sportyEmpty && voices < minClusterSources) continue;
    anchors.push({
      id: `cluster:${anchors.length + 1}`,
      home: candidate.home,
      away: candidate.away,
      kickoff: candidate.kickoff,
      league: candidate.league || 'Football',
      homeLogo: candidate.homeLogo || null,
      awayLogo: candidate.awayLogo || null,
      odds: { ...(candidate.odds || {}) },
      sources: {},
    });
    if (sportyEmpty) anchorKind = espn.length ? 'mixed' : 'cluster';
    else if (anchorKind === 'sportybet') anchorKind = 'sportybet+cluster';
  }

  if (!anchors.length) {
    const previous = (previousMatches || []).filter((row) => Date.parse(row.kickoff) > Date.now() - 36e5);
    for (const row of previous) {
      anchors.push({
        id: row.id,
        home: row.home,
        away: row.away,
        kickoff: row.kickoff,
        league: row.league || 'Football',
        homeLogo: row.homeLogo || null,
        awayLogo: row.awayLogo || null,
        odds: { ...(row.odds || {}) },
        sources: {},
      });
    }
    if (anchors.length) anchorKind = 'previous';
  }

  reusePreviousIds(anchors, previousMatches);
  return { anchors, anchor: anchors.length ? anchorKind : 'none' };
}

export function fillMatchOdds(match, { previousMatches = [], previousHistory = {}, now = Date.now() } = {}) {
  const odds = { ...(match.odds || {}) };
  const sources = { ...(match.oddsSources || {}) };
  for (const key of ODDS_KEYS) {
    if (validOdds(odds[key])) sources[key] = sources[key] || originatingOddsSource(match, key);
  }

  const fillers = oddsFillers(match);
  for (const filler of fillers) {
    for (const key of ODDS_KEYS) {
      if (validOdds(odds[key]) || !validOdds(filler.odds?.[key])) continue;
      odds[key] = Number(filler.odds[key]);
      sources[key] = filler.source;
    }
  }

  const previous = previousOddsFor(match, previousMatches, previousHistory);
  let carriedForward = false;
  if (Date.parse(match.kickoff) > now - 36e5) {
    for (const key of ODDS_KEYS) {
      if (validOdds(odds[key]) || !validOdds(previous?.odds?.[key])) continue;
      odds[key] = Number(previous.odds[key]);
      sources[key] = 'carried-forward';
      carriedForward = true;
    }
  }

  const liveKeys = ODDS_KEYS.filter((key) => validOdds(odds[key]) && sources[key] && sources[key] !== 'carried-forward');
  const liveSporty = MARKET_KEYS['1x2'].every((key) => sources[key] === 'sportybet')
    || MARKET_KEYS.ou25.every((key) => sources[key] === 'sportybet')
    || MARKET_KEYS.btts.every((key) => sources[key] === 'sportybet');

  const filled = {
    ...match,
    odds,
    implied: impliedFromMatchOdds(odds, match.implied),
    oddsSources: sources,
    selections: match.selections || match.sources?.sportybet?.selections || null,
    outcomeIds: match.outcomeIds || match.sources?.sportybet?.outcomeIds || null,
    oddsMeta: {
      carriedForward,
      live: liveKeys.length > 0,
      liveSporty,
      primary: primaryOddsSource({ ...match, odds, oddsSources: sources }),
    },
  };
  return applyVigGate(filled);
}

export function impliedFromMatchOdds(odds, fallback = null) {
  return {
    '1x2': impliedFromOdds({ home: odds?.homeWin, draw: odds?.draw, away: odds?.awayWin }) || fallback?.['1x2'] || null,
    ou25: impliedFromOdds({ over: odds?.over25, under: odds?.under25 }) || fallback?.ou25 || null,
    btts: impliedFromOdds({ yes: odds?.bttsYes, no: odds?.bttsNo }) || fallback?.btts || null,
  };
}

function bookmakerAnchor(sourceId, row, index) {
  return {
    id: row.id ? `${sourceId}:${row.id}` : `${sourceId}:${index + 1}`,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league,
    homeLogo: row.homeLogo || null,
    awayLogo: row.awayLogo || null,
    form: row.form || null,
    odds: { ...(row.odds || {}) },
    sources: { [sourceId]: row },
  };
}

function clusterAnchor(cluster) {
  const members = cluster.members || [];
  const withKickoff = members.find((row) => row.kickoff) || cluster.anchor;
  const withOdds = members.find((row) => ODDS_KEYS.some((key) => validOdds(row.odds?.[key])));
  return {
    ...withKickoff,
    home: withKickoff.home || cluster.anchor.home,
    away: withKickoff.away || cluster.anchor.away,
    kickoff: withKickoff.kickoff || cluster.anchor.kickoff || null,
    league: withKickoff.league || cluster.anchor.league,
    odds: { ...(withOdds?.odds || withKickoff.odds || {}) },
  };
}

function reusePreviousIds(anchors, previousMatches) {
  if (!previousMatches?.length) return;
  const used = new Set();
  for (const anchor of anchors) {
    const available = previousMatches.filter((row) => row?.id && !used.has(row.id));
    const hit = matchFixture(anchor, available, { threshold: 0.78, windowHours: 3 });
    if (hit?.candidate?.id) {
      anchor.id = hit.candidate.id;
      used.add(hit.candidate.id);
    }
  }
}

function oddsFillers(match) {
  const fillers = [];
  const sources = match.sources || {};
  for (const id of BOOKMAKER_ORDER) {
    if (sources[id]?.odds) fillers.push({ source: id, odds: sources[id].odds });
  }
  for (const [id, source] of Object.entries(sources)) {
    if (BOOKMAKER_ORDER.includes(id) || !source?.odds) continue;
    if (ODDS_KEYS.some((key) => validOdds(source.odds[key]))) fillers.push({ source: id, odds: source.odds });
  }
  return fillers;
}

function previousOddsFor(match, previousMatches, previousHistory) {
  const byId = previousHistory?.matches?.[match.id];
  if (byId?.odds && ODDS_KEYS.some((key) => validOdds(byId.odds[key]))) {
    return { odds: byId.odds, live: byId.oddsLive !== false };
  }
  const hit = matchFixture(match, previousMatches || [], { threshold: 0.78, windowHours: 3 });
  if (hit?.candidate?.odds) return { odds: hit.candidate.odds, live: hit.candidate.oddsMeta?.live !== false };
  return null;
}

function originatingOddsSource(match, key) {
  for (const id of BOOKMAKER_ORDER) {
    if (validOdds(match.sources?.[id]?.odds?.[key])) return id;
  }
  for (const [id, source] of Object.entries(match.sources || {})) {
    if (validOdds(source?.odds?.[key])) return id;
  }
  return primaryOddsSource(match);
}

function primaryOddsSource(match) {
  const sources = match.oddsSources || {};
  if (MARKET_KEYS['1x2'].some((key) => sources[key] === 'sportybet')) return 'sportybet';
  if (sources.homeWin) return sources.homeWin;
  if (match.sources?.sportybet) return 'sportybet';
  if (match.sources?.espn) return 'espn';
  if (match.sources?.pinnacle) return 'pinnacle';
  return 'unknown';
}
