import { impliedFromOdds } from './odds.mjs';
import { isSrlMatch, rejectSrlMatches } from './srl.mjs';
import { preferredCappedMarket } from './standing-rules.mjs';
import { fixtureSimilarity } from './normalize.mjs';
import { matchFixture } from './match.mjs';

export const BETKING_HOSTS = [
  'https://sportsapibetking.betagy.services',
  'https://sportsapicdn-desktop.betking.com',
  'https://sportsapicdn-mobile.betking.com',
];

export const BETKING_DISPLAY_PATHS = [
  '/api/displayfeeds/GetPopularEventsForSportId/36/false/false/1',
  '/api/displayfeeds/GetPopularEventsForSportId/36/false/false/2',
  '/api/displayfeeds/GetPopularEventsForSportId/36/false/true/1',
];

export const BETKING_EXTRA_PATHS = [
  '/api/feeds/prematch/mostpopularsports/en/1/5/15/',
  '/api/feeds/prematch/en/4/20000841/0/0',
  '/api/feeds/prematch/en/4/20000863/0/0',
  '/api/feeds/prematch/en/4/20000909/0/0',
  '/api/feeds/prematch/en/4/20001007/0/0',
  '/api/feeds/prematch/en/4/20001108/0/0',
  '/api/feeds/prematch/en/4/20001104/0/0',
  '/api/feeds/prematch/en/4/20003775/0/0',
];

export function betkingUrls() {
  const urls = [];
  for (const host of BETKING_HOSTS) {
    for (const path of BETKING_DISPLAY_PATHS) urls.push(`${host}${path}`);
  }
  for (const path of BETKING_EXTRA_PATHS) {
    urls.push(`https://sportsapicdn-desktop.betking.com${path}`);
    urls.push(`https://sportsapicdn-mobile.betking.com${path}`);
  }
  return urls;
}

export function parseBetkingPayload(raw) {
  const data = typeof raw === 'string' ? safeJson(raw) : raw;
  if (!data) return [];
  const items = collectItems(data);
  const fixtures = [];
  const seen = new Set();
  for (const item of items) {
    const fixture = fixtureFromItem(item);
    if (!fixture) continue;
    const key = fixture.id || `${fixture.home}|${fixture.away}|${fixture.kickoff}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fixtures.push(fixture);
  }
  return rejectSrlMatches(fixtures).sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

export function fixtureFromItem(item) {
  if (!item || typeof item !== 'object') return null;
  const teams = teamNames(item);
  if (!teams.home || !teams.away) return null;
  const kickoff = kickoffIso(item);
  if (!kickoff) return null;
  if (Date.parse(kickoff) <= Date.now() - 36e5) return null;
  const league = [item.CategoryName, item.TournamentName, item.league, item.tournament]
    .filter(Boolean)
    .join(' · ') || item.TournamentName || item.CategoryName || 'Football';
  const row = {
    id: String(item.ItemID || item.itemId || item.id || `${teams.home}-${teams.away}-${kickoff}`),
    home: teams.home,
    away: teams.away,
    kickoff,
    league,
    tournament: item.TournamentName || item.tournament || null,
    category: item.CategoryName || item.category || null,
    odds: {},
    markets: {},
    popular: Boolean(item.popular),
  };
  if (isSrlMatch(row) || isSrlMatch(item)) return null;
  applyOddsCollections(row, item.OddsCollection || item.oddsCollection || item.Markets || []);
  applyFlatOdds(row, item);
  fillMarkets(row);
  return row;
}

export function impliedFavorite(odds) {
  const oneXtwo = impliedFromOdds({ home: odds?.homeWin, draw: odds?.draw, away: odds?.awayWin });
  if (!oneXtwo) return null;
  const pick = Object.entries(oneXtwo).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs: oneXtwo };
}

export function buildBetkingBoard(fixtures, matches) {
  const board = [];
  for (const fixture of rejectSrlMatches(fixtures)) {
    const hit = matchFixture(
      { home: fixture.home, away: fixture.away, kickoff: fixture.kickoff },
      matches || [],
    );
    const match = hit?.candidate || null;
    if (match && isSrlMatch(match)) continue;
    const favorite = impliedFavorite(fixture.odds);
    const consensus = preferredCappedMarket(match) || match?.top || null;
    const sportyOdds = consensus?.sportyOdds ?? sportyOddsForFavorite(match, favorite);
    const betkingOdds = favorite ? oddsForPick(fixture.odds, favorite.pick) : null;
    const valueEdge = consensus?.blendedPick != null && sportyOdds
      ? Math.round((consensus.blendedPick - (1 / sportyOdds)) * 10000) / 10000
      : null;
    board.push({
      id: match?.id || `betking:${fixture.id}`,
      betkingId: fixture.id,
      home: match?.home || fixture.home,
      away: match?.away || fixture.away,
      league: match?.league || fixture.league,
      kickoff: match?.kickoff || fixture.kickoff,
      matched: Boolean(match),
      popular: Boolean(fixture.popular),
      betkingOdds: fixture.odds,
      betkingFavorite: favorite,
      betkingFavoriteOdds: betkingOdds,
      consensusPick: consensus?.pick || null,
      consensusLabel: consensus?.label || null,
      consensusMarket: consensus?.market || null,
      agreement: consensus?.agreement ?? null,
      sources: consensus?.sources ?? 0,
      agreeing: consensus?.agreeing ?? 0,
      sportyOdds: sportyOdds ?? null,
      valueEdge: consensus?.valueEdge ?? valueEdge,
      oddsDelta: sportyOdds != null && betkingOdds != null ? Math.round((sportyOdds - betkingOdds) * 100) / 100 : null,
      formSummary: formSummary(match),
      ftsSummary: ftsSummary(match),
      newsSummary: match?.squadVerdict?.detail || newsSummary(match),
      dnaBadge: match?.squadVerdict?.badge || (match?.formDna?.available ? 'Form DNA' : null),
      booking: consensus?.booking || match?.markets?.[consensus?.market]?.booking || null,
      excludeFromSlips: Boolean(match?.excludeFromSlips || match?.squadVerdict?.excludeFromSlips || match?.marketInvestigation?.verdict === 'trap'),
      marketInvestigation: match?.marketInvestigation || null,
    });
  }
  return board.sort((a, b) => Number(b.popular) - Number(a.popular) || a.kickoff.localeCompare(b.kickoff));
}

export function attachBetkingPicks(matches, board) {
  const byId = new Map((board || []).filter((row) => row.matched).map((row) => [row.id, row]));
  return (matches || []).map((match) => {
    const row = byId.get(match.id);
    if (!row) return match;
    const market = preferredCappedMarket(match)
      || (row.consensusMarket && match.markets?.[row.consensusMarket]
        ? match.markets[row.consensusMarket]
        : match.top);
    return {
      ...match,
      betking: row,
      betkingPick: market?.pick ? {
        market: market.market,
        pick: market.pick,
        label: market.label,
        odds: market.sportyOdds,
        agreement: market.agreement,
        sources: market.sources,
        booking: market.booking || row.booking,
      } : null,
    };
  });
}

function collectItems(data, out = [], popular = false) {
  if (!data) return out;
  if (Array.isArray(data)) {
    for (const row of data) collectItems(row, out, popular);
    return out;
  }
  if (typeof data !== 'object') return out;
  const areaName = data.Area?.AreaName || data.areaName || '';
  const nextPopular = popular || /popular/i.test(areaName);
  if (looksLikeItem(data)) {
    out.push({ ...data, popular: nextPopular || data.popular });
    return out;
  }
  for (const key of ['AreaMatches', 'Items', 'Events', 'events', 'Matches', 'matches', 'data']) {
    if (data[key]) collectItems(data[key], out, nextPopular);
  }
  return out;
}

function looksLikeItem(row) {
  return Boolean(
    (row.ItemName || row.itemName || (row.home && row.away) || (row.HomeTeam && row.AwayTeam))
    && (row.ItemDate || row.itemDate || row.kickoff || row.MatchTime != null || row.OddsCollection || row.odds),
  );
}

function teamNames(item) {
  const teams = Array.isArray(item.Teams) ? [...item.Teams].sort((a, b) => (a.ItemOrder || 0) - (b.ItemOrder || 0)) : [];
  if (teams.length >= 2 && teams[0]?.Name && teams[1]?.Name) {
    return { home: teams[0].Name, away: teams[1].Name };
  }
  if (item.home && item.away) return { home: item.home, away: item.away };
  if (item.HomeTeam && item.AwayTeam) return { home: item.HomeTeam, away: item.AwayTeam };
  const text = String(item.ItemName || item.itemName || item.match || '');
  const parts = text.split(/\s+-\s+|\s+vs\.?\s+/i);
  if (parts.length >= 2) return { home: parts[0].trim(), away: parts.slice(1).join(' - ').trim() };
  return { home: '', away: '' };
}

function kickoffIso(item) {
  const raw = item.ItemDate || item.itemDate || item.kickoff || item.StartDate || item.startTime;
  if (!raw && item.MatchTime) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function applyOddsCollections(row, collections) {
  for (const collection of collections || []) {
    const typeName = String(collection?.OddsType?.OddsTypeName || collection?.name || collection?.market || '');
    const special = Number(collection?.SpecialBetValue ?? collection?.special ?? 0);
    const outcomes = collection?.MatchOdds || collection?.outcomes || [];
    const named = {};
    for (const outcome of outcomes) {
      const name = String(outcome?.OddAttribute?.OddName || outcome?.name || outcome?.label || '').trim();
      const odds = Number(outcome?.Outcome?.OddOutcome ?? outcome?.odds ?? outcome?.price);
      if (!name || !(odds > 1)) continue;
      named[name] = odds;
    }
    if (/^1X2$/i.test(typeName) || typeName === '1X2') {
      if (named['1']) row.odds.homeWin = named['1'];
      if (named.X) row.odds.draw = named.X;
      if (named['2']) row.odds.awayWin = named['2'];
    } else if (/double chance/i.test(typeName)) {
      if (named['1X']) row.odds.dc1x = named['1X'];
      if (named['12']) row.odds.dc12 = named['12'];
      if (named.X2) row.odds.dcX2 = named.X2;
    } else if (/draw no bet/i.test(typeName)) {
      if (named['1 DNB'] || named['1']) row.odds.dnbHome = named['1 DNB'] || named['1'];
      if (named['2 DNB'] || named['2']) row.odds.dnbAway = named['2 DNB'] || named['2'];
    } else if (/gg\/ng|btts|goal\/no goal/i.test(typeName)) {
      if (named.GG || named.Yes) row.odds.bttsYes = named.GG || named.Yes;
      if (named.NG || named.No) row.odds.bttsNo = named.NG || named.No;
    } else if (/total goals|over\/under/i.test(typeName)) {
      if (special === 1.5 || /1\.5/.test(typeName)) {
        if (named.Over) row.odds.over15 = named.Over;
        if (named.Under) row.odds.under15 = named.Under;
      } else if (special === 2.5 || /2\.5/.test(typeName) || !special) {
        if (named.Over) row.odds.over25 = named.Over;
        if (named.Under) row.odds.under25 = named.Under;
      } else if (special === 3.5 || /3\.5/.test(typeName)) {
        if (named.Over) row.odds.over35 = named.Over;
        if (named.Under) row.odds.under35 = named.Under;
      }
    }
  }
}

function applyFlatOdds(row, item) {
  const odds = item.odds || {};
  for (const [key, value] of Object.entries(odds)) {
    if (Number(value) > 1 && row.odds[key] == null) row.odds[key] = Number(value);
  }
  if (Number(item.home) > 1 && Number(item.draw) > 1) {
    row.odds.homeWin = row.odds.homeWin || Number(item.home);
    row.odds.draw = row.odds.draw || Number(item.draw);
    row.odds.awayWin = row.odds.awayWin || Number(item.away);
  }
}

function fillMarkets(row) {
  const oneXtwo = impliedFromOdds({ home: row.odds.homeWin, draw: row.odds.draw, away: row.odds.awayWin });
  if (oneXtwo) {
    const pick = Object.entries(oneXtwo).sort((a, b) => b[1] - a[1])[0];
    row.markets['1x2'] = { pick: pick[0], probability: pick[1], probs: oneXtwo };
  }
  const ou = impliedFromOdds({ over: row.odds.over25, under: row.odds.under25 });
  if (ou) {
    const pick = Object.entries(ou).sort((a, b) => b[1] - a[1])[0];
    row.markets.ou25 = { pick: pick[0], probability: pick[1], probs: ou };
  }
  const btts = impliedFromOdds({ yes: row.odds.bttsYes, no: row.odds.bttsNo });
  if (btts) {
    const pick = Object.entries(btts).sort((a, b) => b[1] - a[1])[0];
    row.markets.btts = { pick: pick[0], probability: pick[1], probs: btts };
  }
  const dc = impliedFromOdds({ dc1x: row.odds.dc1x, dc12: row.odds.dc12, dcX2: row.odds.dcX2 });
  if (dc) {
    const pick = Object.entries(dc).sort((a, b) => b[1] - a[1])[0];
    row.markets.dc = { pick: pick[0], probability: pick[1], probs: dc };
  }
}

function oddsForPick(odds, pick) {
  if (pick === 'home') return odds?.homeWin ?? null;
  if (pick === 'draw') return odds?.draw ?? null;
  if (pick === 'away') return odds?.awayWin ?? null;
  return null;
}

function sportyOddsForFavorite(match, favorite) {
  if (!match || !favorite) return match?.top?.sportyOdds ?? null;
  if (favorite.pick === 'home') return match.odds?.homeWin ?? match.markets?.['1x2']?.sportyOdds ?? null;
  if (favorite.pick === 'away') return match.odds?.awayWin ?? null;
  if (favorite.pick === 'draw') return match.odds?.draw ?? null;
  return match.top?.sportyOdds ?? null;
}

function formSummary(match) {
  const home = match?.formDna?.home;
  const away = match?.formDna?.away;
  if (!home?.last5 && !away?.last5) return match?.squadVerdict?.formLine || null;
  return `${home?.last5 || '—'} vs ${away?.last5 || '—'}`;
}

function ftsSummary(match) {
  const home = match?.formDna?.home;
  const away = match?.formDna?.away;
  if (home?.ftsRate == null && away?.ftsRate == null) return null;
  const pct = (value) => (value == null ? '—' : `${Math.round(value * 100)}%`);
  return `FTS ${pct(home?.ftsRate)} vs ${pct(away?.ftsRate)}`;
}

function newsSummary(match) {
  if (!match?.teamNews?.available) return null;
  const home = match.teamNews.home;
  const away = match.teamNews.away;
  const bits = [];
  if (home?.out?.length) bits.push(`${match.home} out ${home.out.length}`);
  if (away?.out?.length) bits.push(`${match.away} out ${away.out.length}`);
  return bits.join(' · ') || null;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function namesClose(a, b) {
  return fixtureSimilarity(a.home, a.away, b.home, b.away).score >= 0.74;
}
