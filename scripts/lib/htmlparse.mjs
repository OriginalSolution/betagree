import { decodeHtml, stripTags } from './http.mjs';
import { fixture, probs1x2, parseIso } from './picks.mjs';
import { impliedFromOdds } from './odds.mjs';
import { teamSimilarity } from './normalize.mjs';
import { mapPick } from './picks.mjs';

export function blocks(html, splitter) {
  return String(html || '').split(splitter).slice(1);
}

export function attr(html, name) {
  const re = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i');
  return decodeHtml(String(html || '').match(re)?.[1] || '');
}

export function inner(html, className) {
  const re = new RegExp(`class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)<`, 'i');
  return decodeHtml(stripTags(String(html || '').match(re)?.[1] || ''));
}

export function allInner(html, className) {
  const re = new RegExp(`class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)<`, 'gi');
  return [...String(html || '').matchAll(re)].map((match) => decodeHtml(stripTags(match[1])));
}

export function textOf(html) {
  return decodeHtml(stripTags(html));
}

export function pctNum(value) {
  const n = Number(String(value || '').replace('%', '').trim());
  return Number.isFinite(n) ? n : null;
}

export function unixKickoff(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const ms = n > 1e12 ? n : n * 1000;
  return new Date(ms).toISOString();
}

export function splitTeams(value) {
  const text = decodeHtml(value);
  const match = text.match(/(.+?)\s+(?:vs\.?|v\.?s\.?|v|–|-|—)\s+(.+)/i);
  if (!match) return null;
  return { home: match[1].trim(), away: match[2].trim() };
}

export function teamsFromSlug(slug) {
  const text = decodeHtml(String(slug || '').replace(/[-_]+/g, ' '));
  return splitTeams(text.replace(/\s+/g, ' '));
}

export function marketsFromScore(homeGoals, awayGoals, probability = 0.58) {
  const home = Number(homeGoals);
  const away = Number(awayGoals);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return {};
  const pick = home > away ? 'home' : home < away ? 'away' : 'draw';
  const markets = {
    '1x2': { pick, probability, predictedScore: `${home}-${away}` },
    ou25: { pick: home + away > 2.5 ? 'over' : 'under', probability },
    ou15: { pick: home + away > 1.5 ? 'over' : 'under', probability },
    ou35: { pick: home + away > 3.5 ? 'over' : 'under', probability },
    btts: { pick: home > 0 && away > 0 ? 'yes' : 'no', probability },
  };
  if (home !== away) markets.dnb = { pick: home > away ? 'home' : 'away', probability };
  return markets;
}

export function ou25FromPct(overPct) {
  const over = pctNum(overPct);
  if (over == null) return null;
  const p = over > 1 ? over / 100 : over;
  return {
    pick: p >= 0.5 ? 'over' : 'under',
    probability: p >= 0.5 ? p : 1 - p,
    probs: { over: p, under: 1 - p },
  };
}

export function bttsFromPct(yesPct) {
  const yes = pctNum(yesPct);
  if (yes == null) return null;
  const p = yes > 1 ? yes / 100 : yes;
  return {
    pick: p >= 0.5 ? 'yes' : 'no',
    probability: p >= 0.5 ? p : 1 - p,
    probs: { yes: p, no: 1 - p },
  };
}

export function probsFromOdds(home, draw, away) {
  const implied = impliedFromOdds({ home, draw, away });
  if (!implied) return null;
  const pick = Object.entries(implied).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs: implied };
}

export function marketsFromTip(tip, home, away, probability = 0.58) {
  const p = Number(probability);
  const prob = Number.isFinite(p) ? (p > 1 ? p / 100 : p) : 0.58;
  const mapped = mapPick(tip);
  if (mapped) return { [mapped.market]: { pick: mapped.pick, probability: prob } };
  const text = String(tip || '').trim();
  if (!text) return {};
  const score = text.match(/\b(\d)\s*[-:–]\s*(\d)\b/);
  if (score && !/over|under|btts/i.test(text)) return marketsFromScore(score[1], score[2], prob);
  const cleaned = text.replace(/\b(to win|win|gagne|gana|vince)\b/gi, '').trim();
  if (home && teamSimilarity(cleaned, home) >= 0.78) return { '1x2': { pick: 'home', probability: prob } };
  if (away && teamSimilarity(cleaned, away) >= 0.78) return { '1x2': { pick: 'away', probability: prob } };
  if (/\bdraw\b|\bempate\b/i.test(text)) return { '1x2': { pick: 'draw', probability: prob } };
  return {};
}

export function mergeMarkets(...parts) {
  return Object.assign({}, ...parts.filter(Boolean));
}

export function pushFixture(list, home, away, kickoff, markets, extra = {}) {
  const row = fixture(home, away, kickoff ? parseIso(kickoff) || kickoff : null, markets, extra);
  if (row) list.push(row);
  return row;
}

export function oneXtwo(home, draw, away) {
  return probs1x2(home, draw, away);
}

export function absUrl(href, origin) {
  if (!href) return null;
  try {
    return new URL(href, origin).href;
  } catch {
    return null;
  }
}

export function uniqueLinks(html, re, origin) {
  const seen = new Set();
  const links = [];
  for (const match of String(html || '').matchAll(re)) {
    const href = absUrl(match[1] || match[0], origin);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    links.push(href);
  }
  return links;
}

export function upcomingIsoDates(days = 2) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function upcomingDmyDates(days = 3) {
  return upcomingIsoDates(days).map((iso) => {
    const [y, m, d] = iso.split('-');
    return `${d}-${m}-${y}`;
  });
}
