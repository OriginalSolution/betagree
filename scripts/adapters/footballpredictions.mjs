import { decodeHtml, fetchText, mapPool } from '../lib/http.mjs';

export const sourceId = 'footballpredictions';
export const meta = {
  id: 'footballpredictions',
  name: 'FootballPredictions.ai',
  category: 'statistical model',
  weight: 1.0,
};
export const pull = pullFootballPredictions;


const LISTINGS = [
  'https://footballpredictions.ai/',
  'https://footballpredictions.ai/tomorrow',
  'https://footballpredictions.ai/after-tomorrow',
  'https://footballpredictions.ai/football-predictions/1x2-predictions/',
  'https://footballpredictions.ai/football-predictions/btts-predictions/',
  'https://footballpredictions.ai/football-predictions/over-under-predictions/',
  'https://footballpredictions.ai/football-predictions/correct-score-predictions/',
];

export async function pullFootballPredictions() {
  const pages = await mapPool(LISTINGS, 4, async (url) => {
    try {
      return { url, html: await fetchText(url) };
    } catch (error) {
      return { url, error: error.message };
    }
  });
  const byKey = new Map();
  for (const page of pages) {
    if (!page.html) continue;
    for (const fixture of parseListing(page.html, page.url)) {
      const key = fixture.url || `${fixture.home}|${fixture.away}|${fixture.kickoff}`;
      const current = byKey.get(key) || fixture;
      current.markets = { ...current.markets, ...fixture.markets };
      if (fixture.predictedScore) current.predictedScore = fixture.predictedScore;
      byKey.set(key, current);
    }
  }

  const listing = [...byKey.values()];
  const needPages = listing.filter((row) => row.url && (!row.markets['1x2'] || !row.markets.ou25 || !row.markets.btts));
  const details = await mapPool(needPages.slice(0, 60), 5, async (row) => {
    try {
      return { url: row.url, html: await fetchText(row.url, { retries: 0, timeoutMs: 15000 }) };
    } catch {
      return null;
    }
  });
  for (const detail of details) {
    if (!detail?.html) continue;
    const parsed = parseMatchPage(detail.html);
    const current = byKey.get(detail.url);
    if (!current || !parsed) continue;
    current.markets = { ...current.markets, ...parsed.markets };
    if (parsed.predictedScore) current.predictedScore = parsed.predictedScore;
    if (parsed.home) current.home = parsed.home;
    if (parsed.away) current.away = parsed.away;
  }

  const fixtures = [...byKey.values()].filter((row) => row.home && row.away && Object.keys(row.markets).length);
  if (!fixtures.length) throw new Error('FootballPredictions.ai returned no fixtures');
  return { source: sourceId, fixtures };
}

export function parseListing(html, pageUrl = '') {
  const fixtures = [];
  const events = [...String(html).matchAll(/<script type = "application\/ld\+json" >(\{[\s\S]*?\})<\/script>/g)];
  for (const match of events) {
    try {
      const data = JSON.parse(match[1].replace(/\\\//g, '/'));
      if (data['@type'] !== 'SportsEvent') continue;
      fixtures.push({
        home: data.homeTeam?.name,
        away: data.awayTeam?.name,
        kickoff: data.startDate ? new Date(data.startDate).toISOString() : null,
        league: data.location?.name || null,
        url: data.url,
        markets: {},
      });
    } catch {
      // ignore malformed JSON-LD
    }
  }

  const cards = [...String(html).matchAll(/<a href="(https:\/\/footballpredictions\.ai\/football-predictions\/[^"]*predictions-tips-[^"]+)"[^>]*>[\s\S]*?<\/a>/gi)];
  cards.forEach((match, index) => {
    const card = match[0];
    const teams = [...card.matchAll(/class="match-team">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(card.match(/match-tip-show">([^<]+)/)?.[1] || '');
    const target = fixtures.find((row) => row.url === match[1]) || fixtures[index] || {
      home: teams[0],
      away: teams[1],
      kickoff: unixKickoff(card),
      url: match[1],
      markets: {},
    };
    target.url = target.url || match[1];
    if (teams[0]) target.home = target.home || teams[0];
    if (teams[1]) target.away = target.away || teams[1];
    applyTip(target, tip, pageUrl);
    if (!fixtures.includes(target) && target.home && target.away) fixtures.push(target);
  });
  for (const match of String(html).matchAll(/https:\/\/footballpredictions\.ai\/football-predictions\/([a-z0-9-]+)-vs-([a-z0-9-]+)-predictions-tips-([^"'\\\s]+)/gi)) {
    const url = match[0];
    if (fixtures.some((row) => row.url === url)) continue;
    fixtures.push({
      home: decodeURIComponent(match[1]).replace(/-/g, ' '),
      away: decodeURIComponent(match[2]).replace(/-/g, ' '),
      kickoff: null,
      url,
      markets: {},
    });
  }
  return fixtures.filter((row) => row.home && row.away);
}

export function parseMatchPage(html) {
  const text = String(html);
  const home = decodeHtml(text.match(/"homeTeam":\s*\{\s*"@type":\s*"SportsTeam",\s*"name":\s*"([^"]+)"/)?.[1]);
  const away = decodeHtml(text.match(/"awayTeam":\s*\{\s*"@type":\s*"SportsTeam",\s*"name":\s*"([^"]+)"/)?.[1]);
  const one = decodeHtml(text.match(/1x2 Prediction<\/h2>[\s\S]*?<div class="tip">([^<]+)/i)?.[1] || '');
  const btts = decodeHtml(text.match(/BTTS Prediction<\/h2>[\s\S]*?<div class="tip">([^<]+)/i)?.[1] || '');
  const ou = decodeHtml(text.match(/Over Under Prediction<\/h2>[\s\S]*?<div class="tip">([^<]+)/i)?.[1] || '');
  const score = decodeHtml(text.match(/Correct Score Prediction<\/h2>[\s\S]*?<div class="tip">([^<]+)/i)?.[1] || '');
  const markets = {};
  const pick1x2 = map1x2(one);
  if (pick1x2) markets['1x2'] = pickOnly(pick1x2);
  if (/over 2\.5/i.test(ou)) markets.ou25 = pickOnly('over');
  if (/under 2\.5/i.test(ou)) markets.ou25 = pickOnly('under');
  if (/^yes$/i.test(btts)) markets.btts = pickOnly('yes');
  if (/^no$/i.test(btts)) markets.btts = pickOnly('no');
  return { home, away, predictedScore: score || null, markets };
}

function applyTip(fixture, tip, pageUrl) {
  if (!tip) return;
  fixture.markets = fixture.markets || {};
  if (/1x2/.test(pageUrl) || ['1', 'X', '2', '1X', 'X2', '12'].includes(tip)) {
    const pick = map1x2(tip);
    if (pick) fixture.markets['1x2'] = pickOnly(pick);
  }
  if (/btts/.test(pageUrl) || /^(yes|no)$/i.test(tip)) {
    if (/^yes$/i.test(tip)) fixture.markets.btts = pickOnly('yes');
    if (/^no$/i.test(tip)) fixture.markets.btts = pickOnly('no');
  }
  if (/over-under/.test(pageUrl) || /over|under/i.test(tip)) {
    if (/over 2\.5/i.test(tip)) fixture.markets.ou25 = pickOnly('over');
    if (/under 2\.5/i.test(tip)) fixture.markets.ou25 = pickOnly('under');
  }
  if (/correct-score/.test(pageUrl) || /^\d+\s*-\s*\d+$/.test(tip)) {
    fixture.predictedScore = tip.replace(/\s+/g, '');
  }
}

function map1x2(tip) {
  const value = String(tip || '').trim().toUpperCase();
  if (value === '1') return 'home';
  if (value === 'X') return 'draw';
  if (value === '2') return 'away';
  if (value === '1X') return 'home';
  if (value === 'X2') return 'away';
  return null;
}

function pickOnly(pick) {
  return { pick, probability: 0.58 };
}

function unixKickoff(card) {
  const unix = Number(card.match(/data-date='(\d+)'/)?.[1]);
  return Number.isFinite(unix) ? new Date(unix * 1000).toISOString() : null;
}
