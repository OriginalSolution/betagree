import { decodeHtml, fetchText, sleep, stripTags } from '../lib/http.mjs';
import { impliedFromOdds } from '../lib/odds.mjs';
import { dedupeFixtures, fixture } from '../lib/picks.mjs';
import { streakDateMeta } from '../lib/streak-dna.mjs';

export const meta = {
  id: 'betexplorer_streaks',
  name: 'BetExplorer Streaks',
  category: 'statistical model',
  weight: 1.2,
  timeoutMs: 90000,
};

const TABS = [
  { id: 'wins', url: 'https://www.betexplorer.com/football/streaks/wins/', kind: 'result' },
  { id: 'losses', url: 'https://www.betexplorer.com/football/streaks/losses/', kind: 'result' },
  { id: 'no-losses', url: 'https://www.betexplorer.com/football/streaks/no-losses/', kind: 'result' },
  { id: 'no-wins', url: 'https://www.betexplorer.com/football/streaks/no-wins/', kind: 'result' },
  { id: 'no-draws', url: 'https://www.betexplorer.com/football/streaks/no-draws/', kind: 'result' },
  { id: 'over-under', url: 'https://www.betexplorer.com/football/streaks/over-under-streaks/', kind: 'ou' },
  { id: 'offense', url: 'https://www.betexplorer.com/football/streaks/offense/', kind: 'form' },
  { id: 'defense', url: 'https://www.betexplorer.com/football/streaks/defense/', kind: 'form' },
];

const MIN_COUNT = {
  wins: 4,
  losses: 4,
  'no-losses': 6,
  'no-wins': 6,
  'no-draws': 6,
  over: 4,
  under: 4,
  offense: 6,
  defense: 6,
};

export async function pull() {
  const pages = [];
  const errors = [];
  for (const [index, tab] of TABS.entries()) {
    if (index) await sleep(700);
    try {
      pages.push({ tab, html: await fetchStreakPage(tab.url) });
    } catch (error) {
      errors.push(`${tab.id}: ${error.message}`);
      console.warn(`BetExplorer Streaks skipped ${tab.id}: ${error.message}`);
    }
  }
  const rows = [];
  for (const page of pages) {
    rows.push(...parseStreakPage(page.html, page.tab.id));
  }
  if (!pages.length) throw new Error(errors[0] || 'BetExplorer Streaks returned no pages');
  const fixtures = mergeStreakFixtures(rows);
  if (!fixtures.length) throw new Error('BetExplorer Streaks returned no fixtures');
  return { source: meta.id, fixtures };
}

async function fetchStreakPage(url) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await fetchText(url, { timeoutMs: 14000, retries: 0 });
    } catch (error) {
      lastError = error;
      await sleep(1200 * attempt);
    }
  }
  throw lastError;
}

export function parseStreakPage(html, tabId) {
  if (tabId === 'over-under') return parseOverUnderPage(html);
  if (tabId === 'offense' || tabId === 'defense') return parseFormPage(html, tabId);
  return parseResultPage(html, tabId);
}

export function mergeStreakFixtures(rows) {
  const byKey = new Map();
  for (const row of rows || []) {
    if (!row?.home || !row?.away) continue;
    const key = `${row.home}|${row.away}|${(row.kickoff || '').slice(0, 10)}`;
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, {
        ...row,
        markets: { ...(row.markets || {}) },
        streaks: [...(row.streaks || [])],
      });
      continue;
    }
    current.streaks.push(...(row.streaks || []));
    current.markets = mergeMarkets(current.markets, row.markets, current.streakScore, row.streakScore);
    current.streakScore = Math.max(current.streakScore || 0, row.streakScore || 0);
    current.league = current.league || row.league;
    current.kickoff = current.kickoff || row.kickoff;
    if ((row.streakScore || 0) > (current.primaryScore || 0)) {
      current.streakPick = row.streakPick;
      current.primaryScore = row.streakScore;
    }
  }
  return dedupeFixtures(
    [...byKey.values()].map((row) => {
      const streaks = uniqueStreaks(row.streaks).sort((a, b) => streakWeight(b) - streakWeight(a));
      const streakPick = pickFromStreaks(streaks, row.markets) || row.streakPick;
      const dates = streakDateMeta(row.kickoff);
      return fixture(row.home, row.away, row.kickoff, row.markets, {
        league: row.league || null,
        streaks,
        streakScore: streakScore(streaks),
        streakPick,
        dateKey: dates.dateKey,
        kickoffIso: dates.kickoffIso,
        dateLabel: dates.dateLabel,
        dateBucket: dates.dateBucket,
      });
    }).filter(Boolean),
  );
}

function parseResultPage(html, tabId) {
  const min = MIN_COUNT[tabId] || 4;
  return parseTables(html).flatMap((table) => table.rows.flatMap((row) => {
    if (!row.team || !row.home || !row.away || row.count < min) return [];
    const built = marketsForResultStreak(tabId, row);
    if (!built) return [];
    return [built];
  }));
}

function parseOverUnderPage(html) {
  const tables = parseTables(html);
  const rows = [];
  tables.forEach((table, index) => {
    const type = /title="Unders"/i.test(table.html) || />\s*U\s*<\/th>/i.test(table.html) || index === 1 ? 'under' : 'over';
    const min = MIN_COUNT[type];
    for (const row of table.rows) {
      if (!row.team || !row.home || !row.away || row.count < min) continue;
      rows.push(marketsForOuStreak(type, row));
    }
  });
  return rows.filter(Boolean);
}

function parseFormPage(html, tabId) {
  const tables = parseTables(html);
  const rows = [];
  tables.forEach((table, index) => {
    const worst = /worst/i.test(table.heading) || index === 1;
    for (const row of table.rows) {
      if (!row.team || !row.home || !row.away || (row.games || 0) < MIN_COUNT[tabId]) continue;
      const built = marketsForForm(tabId, worst, row);
      if (built) rows.push(built);
    }
  });
  return rows;
}

function parseTables(html) {
  const source = String(html || '');
  const tables = [];
  const matches = [...source.matchAll(/<table[\s\S]*?<\/table>/gi)];
  for (const match of matches) {
    const start = match.index || 0;
    const heading = stripTags(source.slice(Math.max(0, start - 500), start));
    tables.push({ heading, html: match[0], rows: parseTableRows(match[0]) });
  }
  return tables;
}

function parseTableRows(tableHtml) {
  const rows = [];
  for (const chunk of String(tableHtml).split(/<tr[\s>]/i).slice(1)) {
    if (/<th[\s>]/i.test(chunk)) continue;
    const parsed = parseRow(chunk);
    if (parsed) rows.push(parsed);
  }
  return rows;
}

function parseRow(chunk) {
  const team = decodeHtml(chunk.match(/class="list-events__item__title"[^>]*>([^<]+)/i)?.[1]);
  if (!team) return null;
  const centers = [...chunk.matchAll(/<td class="h-text-center">([^<]+)<\/td>/gi)].map((row) => row[1].trim());
  const count = Number.parseInt(centers[0], 10);
  const games = Number.parseInt(centers[0], 10);
  const goals = Number.parseInt(centers[1], 10);
  const ratio = Number(centers[2]);
  const next = chunk.match(/<td title="(\d{2}\.\d{2}\.\d{4} \d{2}:\d{2})"[^>]*>([\s\S]*?)<\/td>/i);
  const kickoff = parseBetExplorerKickoff(next?.[1]);
  const nextHtml = next?.[2] || '';
  const nextText = stripTags(nextHtml);
  const sides = nextText.split(/\s+-\s+/);
  if (sides.length < 2) return null;
  const home = decodeHtml(sides[0]);
  const away = decodeHtml(sides.slice(1).join(' - '));
  const strong = decodeHtml(nextHtml.match(/<strong>([^<]+)<\/strong>/i)?.[1] || '');
  const side = teamSide(team, home, away, strong, nextHtml);
  if (!side) return null;
  const odds = [...chunk.matchAll(/data-odd="([\d.]+)"/gi)].map((row) => Number(row[1]));
  const league = decodeHtml(chunk.match(/title="([^"]+)"/i)?.[1] || '') || null;
  return {
    team,
    count: Number.isFinite(count) ? count : 0,
    games: Number.isFinite(games) ? games : 0,
    goals: Number.isFinite(goals) ? goals : null,
    ratio: Number.isFinite(ratio) ? ratio : null,
    home,
    away,
    side,
    kickoff,
    league,
    odds,
  };
}

function teamSide(team, home, away, strong, nextHtml) {
  const strongAt = nextHtml.toLowerCase().indexOf('<strong>');
  const dashAt = nextHtml.indexOf(' - ');
  if (strongAt >= 0 && dashAt >= 0) return strongAt < dashAt ? 'home' : 'away';
  if (namesClose(strong || team, home)) return 'home';
  if (namesClose(strong || team, away)) return 'away';
  if (namesClose(team, home)) return 'home';
  if (namesClose(team, away)) return 'away';
  return null;
}

function namesClose(a, b) {
  const left = normalizeName(a);
  const right = normalizeName(b);
  return Boolean(left && right && (left === right || left.includes(right) || right.includes(left)));
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseBetExplorerKickoff(value) {
  const match = String(value || '').match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/);
  if (!match) return null;
  const year = Number(match[3]);
  const month = Number(match[2]);
  const day = Number(match[1]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const offset = cetOffsetHours(year, month, day);
  const utc = Date.UTC(year, month - 1, day, hour - offset, minute);
  return Number.isFinite(utc) ? new Date(utc).toISOString() : null;
}

function cetOffsetHours(year, month, day) {
  const stamp = Date.UTC(year, month - 1, day);
  const dstStart = lastSundayUtc(year, 2);
  const dstEnd = lastSundayUtc(year, 9);
  return stamp >= dstStart && stamp < dstEnd ? 2 : 1;
}

function lastSundayUtc(year, monthIndex) {
  const date = new Date(Date.UTC(year, monthIndex + 1, 0));
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return date.getTime();
}

function marketsForResultStreak(tabId, row) {
  const opponent = row.side === 'home' ? 'away' : 'home';
  const dcPick = row.side === 'home' ? 'dc1x' : 'dcX2';
  const oppDc = opponent === 'home' ? 'dc1x' : 'dcX2';
  let markets = {};
  let label = '';
  let type = tabId;
  let streakPick = null;

  if (tabId === 'wins') {
    const probs = calibrate1x2(winPrior(row.side, row.count), row.odds);
    markets = resultMarkets(probs, row.side);
    label = `${row.team} ${row.count}W streak`;
    streakPick = { market: '1x2', pick: row.side, label: row.side === 'home' ? 'Home win' : 'Away win' };
  } else if (tabId === 'losses') {
    const probs = calibrate1x2(winPrior(opponent, row.count), row.odds);
    markets = resultMarkets(probs, opponent);
    label = `${row.team} ${row.count}L streak`;
    streakPick = { market: '1x2', pick: opponent, label: opponent === 'home' ? 'Home win' : 'Away win' };
  } else if (tabId === 'no-losses') {
    const probs = calibrate1x2(unbeatenPrior(row.side, row.count), row.odds);
    markets = {
      ...resultMarkets(probs, row.side),
      dc: dcMarket(probs, dcPick),
    };
    label = `${row.team} ${row.count} unbeaten`;
    streakPick = { market: 'dc', pick: dcPick, label: dcPick === 'dc1x' ? 'Home or Draw' : 'Draw or Away' };
  } else if (tabId === 'no-wins') {
    const probs = calibrate1x2(unbeatenPrior(opponent, row.count), row.odds);
    markets = {
      ...resultMarkets(probs, opponent),
      dc: dcMarket(probs, oppDc),
    };
    label = `${row.team} ${row.count} winless`;
    streakPick = { market: 'dc', pick: oppDc, label: oppDc === 'dc1x' ? 'Home or Draw' : 'Draw or Away' };
  } else if (tabId === 'no-draws') {
    const probs = calibrate1x2(noDrawPrior(row.odds), row.odds);
    markets = {
      '1x2': marketFromProbs(probs, ['home', 'draw', 'away']),
      dc: dcMarket(probs, 'dc12'),
    };
    label = `${row.team} ${row.count} no-draw`;
    type = 'no-draws';
    streakPick = { market: 'dc', pick: 'dc12', label: 'Home or Away' };
  } else {
    return null;
  }

  return fixture(row.home, row.away, row.kickoff, markets, {
    league: row.league,
    streaks: [{ team: row.team, side: row.side, type, count: row.count, label }],
    streakScore: row.count,
    streakPick,
  });
}

function marketsForOuStreak(type, row) {
  const p = clamp(0.55 + 0.02 * (row.count - 3), 0.56, 0.76);
  const over = type === 'over' ? p : 1 - p;
  const ouOdds = row.odds.length >= 2 ? impliedFromOdds({ over: row.odds[0], under: row.odds[1] }) : null;
  const blendedOver = ouOdds ? clamp(0.45 * over + 0.55 * ouOdds.over, 0.18, 0.82) : over;
  const pick = type === 'over' ? 'over' : 'under';
  const probability = pick === 'over' ? blendedOver : 1 - blendedOver;
  const label = `${type === 'over' ? 'Over' : 'Under'} 2.5 x${row.count}`;
  return fixture(row.home, row.away, row.kickoff, {
    ou25: {
      pick,
      probability,
      probs: { over: blendedOver, under: 1 - blendedOver },
    },
  }, {
    league: row.league,
    streaks: [{ team: row.team, side: row.side, type, count: row.count, label }],
    streakScore: row.count,
    streakPick: { market: 'ou25', pick, label: pick === 'over' ? 'Over 2.5' : 'Under 2.5' },
  });
}

function marketsForForm(tabId, worst, row) {
  const ratio = Number(row.ratio);
  if (!Number.isFinite(ratio)) return null;
  const teamMarket = row.side === 'home' ? 'homeOu05' : 'awayOu05';
  const oppMarket = row.side === 'home' ? 'awayOu05' : 'homeOu05';
  let markets = {};
  let label = '';
  let type = tabId;
  let streakPick = null;
  let score = row.games;

  if (tabId === 'offense' && !worst && ratio >= 1.8) {
    const p = clamp(0.72 + Math.min(0.16, (ratio - 1.8) * 0.08), 0.72, 0.9);
    markets[teamMarket] = twoWay('over', p);
    if (ratio >= 2.4) markets[row.side === 'home' ? 'homeOu15' : 'awayOu15'] = twoWay('over', clamp(p - 0.16, 0.56, 0.78));
    if (ratio >= 2.2) markets.ou25 = twoWay('over', clamp(0.58 + (ratio - 2.2) * 0.08, 0.58, 0.74));
    label = `${row.team} scoring ${ratio.toFixed(1)}`;
    type = 'offense';
    streakPick = { market: teamMarket, pick: 'over', label: `${row.side === 'home' ? 'Home' : 'Away'} Over 0.5` };
    score = Math.round(ratio * 4);
  } else if (tabId === 'offense' && worst && ratio <= 0.9) {
    const p = clamp(0.58 + Math.min(0.16, (0.9 - ratio) * 0.2), 0.58, 0.78);
    markets[teamMarket] = twoWay('under', p);
    label = `${row.team} blunt ${ratio.toFixed(1)}`;
    type = 'offense-worst';
    streakPick = { market: teamMarket, pick: 'under', label: `${row.side === 'home' ? 'Home' : 'Away'} Under 0.5` };
    score = Math.round((1.2 - ratio) * 8);
  } else if (tabId === 'defense' && !worst && ratio <= 0.7) {
    const p = clamp(0.58 + Math.min(0.18, (0.7 - ratio) * 0.25), 0.58, 0.8);
    markets[oppMarket] = twoWay('under', p);
    markets.btts = { pick: 'no', probability: p, probs: { yes: 1 - p, no: p } };
    label = `${row.team} clean ${ratio.toFixed(1)}`;
    type = 'defense';
    streakPick = { market: 'btts', pick: 'no', label: 'BTTS No' };
    score = Math.round((1.1 - ratio) * 8);
  } else if (tabId === 'defense' && worst && ratio >= 1.8) {
    const p = clamp(0.62 + Math.min(0.16, (ratio - 1.8) * 0.1), 0.62, 0.82);
    markets[oppMarket] = twoWay('over', p);
    markets.btts = { pick: 'yes', probability: clamp(p - 0.04, 0.56, 0.78), probs: { yes: clamp(p - 0.04, 0.56, 0.78), no: 1 - clamp(p - 0.04, 0.56, 0.78) } };
    label = `${row.team} leaky ${ratio.toFixed(1)}`;
    type = 'defense-worst';
    streakPick = { market: 'btts', pick: 'yes', label: 'BTTS Yes' };
    score = Math.round(ratio * 4);
  } else {
    return null;
  }

  return fixture(row.home, row.away, row.kickoff, markets, {
    league: row.league,
    streaks: [{ team: row.team, side: row.side, type, count: row.games, label }],
    streakScore: score,
    streakPick,
  });
}

function resultMarkets(probs, side) {
  return {
    '1x2': marketFromProbs(probs, ['home', 'draw', 'away']),
    dc: dcMarket(probs, side === 'home' ? 'dc1x' : 'dcX2'),
    dnb: dnbMarket(probs, side),
  };
}

function winPrior(side, count) {
  const strength = clamp(0.50 + 0.026 * (count - 3) + (side === 'home' ? 0.045 : 0.02), 0.54, 0.8);
  const draw = clamp(0.25 - 0.006 * (count - 3), 0.16, 0.26);
  const opp = Math.max(0.08, 1 - strength - draw);
  const total = strength + draw + opp;
  return side === 'home'
    ? { home: strength / total, draw: draw / total, away: opp / total }
    : { home: opp / total, draw: draw / total, away: strength / total };
}

function unbeatenPrior(side, count) {
  const cover = clamp(0.68 + 0.01 * (count - 5), 0.7, 0.88);
  const win = clamp(cover - 0.22, 0.42, 0.7);
  const draw = cover - win;
  const opp = 1 - cover;
  return side === 'home'
    ? { home: win, draw, away: opp }
    : { home: opp, draw, away: win };
}

function noDrawPrior(odds) {
  const implied = odds?.length >= 3 ? impliedFromOdds({ home: odds[0], draw: odds[1], away: odds[2] }) : null;
  if (implied) {
    const draw = clamp(implied.draw * 0.72, 0.12, 0.24);
    const rest = 1 - draw;
    const homeShare = implied.home / Math.max(0.01, implied.home + implied.away);
    return { home: rest * homeShare, draw, away: rest * (1 - homeShare) };
  }
  return { home: 0.41, draw: 0.18, away: 0.41 };
}

function calibrate1x2(prior, odds) {
  if (!odds || odds.length < 3) return prior;
  const implied = impliedFromOdds({ home: odds[0], draw: odds[1], away: odds[2] });
  if (!implied) return prior;
  return normalizeTriple({
    home: 0.48 * prior.home + 0.52 * implied.home,
    draw: 0.48 * prior.draw + 0.52 * implied.draw,
    away: 0.48 * prior.away + 0.52 * implied.away,
  });
}

function dcMarket(probs, pick) {
  const dc = {
    dc1x: probs.home + probs.draw,
    dc12: probs.home + probs.away,
    dcX2: probs.draw + probs.away,
  };
  return { pick, probability: dc[pick], probs: dc };
}

function dnbMarket(probs, side) {
  const home = probs.home / Math.max(0.01, probs.home + probs.away);
  const mapped = { home, away: 1 - home };
  return { pick: side, probability: mapped[side], probs: mapped };
}

function marketFromProbs(probs, keys) {
  const pick = keys.reduce((best, key) => (probs[key] > probs[best] ? key : best), keys[0]);
  return { pick, probability: probs[pick], probs };
}

function twoWay(pick, probability) {
  const p = clamp(probability, 0.52, 0.9);
  return pick === 'over' || pick === 'yes'
    ? { pick, probability: p, probs: pick === 'yes' ? { yes: p, no: 1 - p } : { over: p, under: 1 - p } }
    : { pick, probability: p, probs: pick === 'no' ? { yes: 1 - p, no: p } : { over: 1 - p, under: p } };
}

function mergeMarkets(left, right, leftScore = 0, rightScore = 0) {
  const markets = { ...(left || {}) };
  for (const [marketId, market] of Object.entries(right || {})) {
    const current = markets[marketId];
    if (!current) {
      markets[marketId] = market;
      continue;
    }
    if (current.pick === market.pick) {
      markets[marketId] = averageMarket(current, market);
      continue;
    }
    markets[marketId] = (rightScore || 0) > (leftScore || 0) ? market : current;
  }
  return markets;
}

function averageMarket(a, b) {
  const keys = [...new Set([...Object.keys(a.probs || {}), ...Object.keys(b.probs || {})])];
  if (!keys.length) return (a.probability || 0) >= (b.probability || 0) ? a : b;
  const probs = {};
  for (const key of keys) probs[key] = ((a.probs?.[key] || 0) + (b.probs?.[key] || 0)) / 2;
  const pick = keys.reduce((best, key) => (probs[key] > probs[best] ? key : best), keys[0]);
  return { pick: a.pick, probability: probs[a.pick] ?? a.probability, probs };
}

function uniqueStreaks(rows) {
  const seen = new Set();
  return (rows || []).filter((row) => {
    const key = `${row.team}|${row.type}|${row.count}|${row.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function streakScore(streaks) {
  return (streaks || []).reduce((best, row) => Math.max(best, streakWeight(row)), 0);
}

function streakWeight(row) {
  const count = Number(row?.count) || 0;
  if (row?.type === 'wins' || row?.type === 'losses') return 300 + count;
  if (['no-losses', 'no-wins', 'no-draws', 'over', 'under'].includes(row?.type)) return 200 + count;
  return count;
}

function pickFromStreaks(streaks, markets) {
  const top = [...(streaks || [])].sort((a, b) => streakWeight(b) - streakWeight(a))[0];
  if (!top) return null;
  if (top.type === 'wins') return { market: '1x2', pick: top.side, label: top.side === 'home' ? 'Home win' : 'Away win' };
  if (top.type === 'losses') {
    const pick = top.side === 'home' ? 'away' : 'home';
    return { market: '1x2', pick, label: pick === 'home' ? 'Home win' : 'Away win' };
  }
  if (top.type === 'no-losses') return { market: 'dc', pick: top.side === 'home' ? 'dc1x' : 'dcX2', label: top.side === 'home' ? 'Home or Draw' : 'Draw or Away' };
  if (top.type === 'no-wins') return { market: 'dc', pick: top.side === 'home' ? 'dcX2' : 'dc1x', label: top.side === 'home' ? 'Draw or Away' : 'Home or Draw' };
  if (top.type === 'no-draws') return { market: 'dc', pick: 'dc12', label: 'Home or Away' };
  if (top.type === 'over' || top.type === 'under') return { market: 'ou25', pick: top.type, label: top.type === 'over' ? 'Over 2.5' : 'Under 2.5' };
  if (markets?.btts?.pick) return { market: 'btts', pick: markets.btts.pick, label: markets.btts.pick === 'yes' ? 'BTTS Yes' : 'BTTS No' };
  return null;
}

function normalizeTriple(probs) {
  const total = probs.home + probs.draw + probs.away;
  return { home: probs.home / total, draw: probs.draw / total, away: probs.away / total };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export { meta as default };
