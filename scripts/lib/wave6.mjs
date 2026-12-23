import { decodeHtml } from './http.mjs';
import { fetchRemote } from './remote.mjs';
import { mapPool } from './http.mjs';
import { dedupeFixtures } from './picks.mjs';
import {
  bttsFromPct,
  marketsFromScore,
  marketsFromTip,
  mergeMarkets,
  oneXtwo,
  ou25FromPct,
  pctNum,
  pushFixture,
  splitTeams,
  textOf,
  unixKickoff,
} from './htmlparse.mjs';

function cleanName(value) {
  return textOf(String(value || ''))
    .replace(/\s+/g, ' ')
    .replace(/\b(VS|V\.S)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function add(list, home, away, kickoff, markets, extra) {
  const cleanHome = cleanName(home);
  const cleanAway = cleanName(away);
  if (!cleanHome || !cleanAway || cleanHome.length > 70 || cleanAway.length > 70) return;
  if (/^(home|away|vs|tip|odds|league|time|match)$/i.test(cleanHome) || /^(home|away|vs|tip|odds|match)$/i.test(cleanAway)) return;
  if (!markets || !Object.keys(markets).length) return;
  pushFixture(list, cleanHome, cleanAway, kickoff, markets, extra);
}

function finish(list) {
  return dedupeFixtures(list);
}

function blocks(html, splitter) {
  return String(html || '').split(splitter).slice(1);
}

function namesFrom(html, re) {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
  return [...String(html || '').matchAll(new RegExp(re.source, flags))].map((m) => decodeHtml(m[1])).filter(Boolean);
}

function unescapeFlight(html) {
  return String(html || '')
    .replace(/\\"/g, '"')
    .replace(/\\u0026/g, '&')
    .replace(/\\n/g, ' ');
}

function slugName(value) {
  return decodeHtml(String(value || '').replace(/[-_]+/g, ' ')).replace(/\s+/g, ' ').trim();
}

function titleCaseSlug(value) {
  return slugName(value).replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function mapWave6Tip(tip, home, away, probability) {
  const raw = String(tip || '').replace(/\s+/g, ' ').trim();
  if (!raw) return {};
  const p = probability || 0.58;
  const mapped = marketsFromTip(normalizeTip(raw, home, away), home, away, p);
  if (Object.keys(mapped).length) return mapped;
  const score = raw.match(/\b(\d)\s*[-:–]\s*(\d)\b/);
  if (score) return marketsFromScore(score[1], score[2], p);
  return {};
}

function normalizeTip(tip, home, away) {
  let text = String(tip || '').replace(/\s+/g, ' ').trim();
  text = text
    .replace(/obie drużyny strzelą:\s*tak|oba týmy dají gól:\s*ano|ambos marcam:\s*sim|btts\s*tak|btts\s*sim/gi, 'BTTS Yes')
    .replace(/obie drużyny strzelą:\s*nie|ambos marcam:\s*não|btts\s*nie|btts\s*não/gi, 'BTTS No')
    .replace(/\bponiżej\s*/gi, 'Under ')
    .replace(/\bpovyżej\s*|\bpowyżej\s*/gi, 'Over ')
    .replace(/\bmenos\s*(de\s*)?/gi, 'Under ')
    .replace(/\bmais\s*(de\s*)?/gi, 'Over ')
    .replace(/\(\s*away win\s*\)|\baway win\b/gi, '2')
    .replace(/\(\s*home win\s*\)|\bhome win\b/gi, '1')
    .replace(/\bdc\s*casa\b/gi, '1X')
    .replace(/\bdc\s*fora\b/gi, 'X2')
    .replace(/\bcasa\b/gi, '1')
    .replace(/\bfora\b/gi, '2')
    .replace(/\bempate\b/gi, 'X')
    .replace(/\bgg\b/gi, 'BTTS Yes')
    .replace(/\bng\b/gi, 'BTTS No')
    .replace(/\+ ?(\d(?:\.\d)?)\s*(?:gols|goals)?/gi, 'Over $1')
    .replace(/(?:^|\s)-\s*(\d(?:\.\d)?)\s*(?:gols|goals)?/gi, ' Under $1')
    .replace(/\bov\s*(\d(?:\.\d)?)/gi, 'Over $1')
    .replace(/\bun\s*(\d(?:\.\d)?)/gi, 'Under $1')
    .replace(/\bo(\d(?:\.\d)?)\b/gi, 'Over $1')
    .replace(/\bu(\d(?:\.\d)?)\b/gi, 'Under $1')
    .replace(/\b1 dnb\b/gi, 'DNB home')
    .replace(/\b2 dnb\b/gi, 'DNB away')
    .replace(/\bdouble chance\s*/gi, '')
    .replace(/\bhome or draw\b/gi, '1X')
    .replace(/\bdraw or away\b|\baway or draw\b/gi, 'X2');
  if (home && new RegExp(`${escapeRe(home)}\\s+or\\s+draw`, 'i').test(tip)) return '1X';
  if (away && new RegExp(`draw\\s+or\\s+${escapeRe(away)}|${escapeRe(away)}\\s+or\\s+draw`, 'i').test(tip)) return 'X2';
  if (/\bnot both teams score\b|\bboth teams not score\b/i.test(tip)) return 'BTTS No';
  if (/\bboth teams score\b/i.test(tip)) return 'BTTS Yes';
  if (home && new RegExp(`${escapeRe(home)}\\s+(win|to win)`, 'i').test(tip) && !/draw/i.test(tip)) return '1';
  if (away && new RegExp(`${escapeRe(away)}\\s+(win|to win)`, 'i').test(tip) && !/draw/i.test(tip)) return '2';
  if (/\bwin\b/i.test(tip) && !/draw/i.test(tip)) {
    const club = tip.replace(/\b(to win|win)\b/ig, '').trim();
    if (home && club && (home.toLowerCase().includes(club.toLowerCase()) || club.toLowerCase().includes(home.toLowerCase().split(' ')[0]))) return '1';
    if (away && club && (away.toLowerCase().includes(club.toLowerCase()) || club.toLowerCase().includes(away.toLowerCase().split(' ')[0]))) return '2';
  }
  return text.trim();
}

function escapeRe(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function oneXtwoMarkets(homePct, drawPct, awayPct) {
  const one = oneXtwo(homePct, drawPct, awayPct);
  return one ? { '1x2': one } : {};
}

function kickoffFromDateTime(date, time) {
  if (!date) return null;
  const stamp = time ? `${date}T${time}:00Z` : `${date}T12:00:00Z`;
  const parsed = Date.parse(stamp);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export function parseSoccerGhost(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const pair = row.match(/href="\/match\/\d+\/[^"]+"[^>]*>([^<]+)<\/a>/);
    if (!pair) continue;
    const teams = splitTeams(decodeHtml(pair[1]));
    if (!teams) continue;
    const kickoff = decodeHtml(row.match(/datetime="([^"]+)"/)?.[1] || '').replace(/&#x2B;/g, '+');
    const pcts = [...row.matchAll(/class="num">(\d+)%/g)].map((m) => Number(m[1]));
    const score = decodeHtml(row.match(/class="num">(\d+\s*[–-]\s*\d+)/)?.[1] || '').replace('–', '-');
    const call = decodeHtml(row.match(/class="call-line"[^>]*>([^<]+)/)?.[1] || '');
    const markets = {};
    if (pcts.length >= 3) Object.assign(markets, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
    if (pcts[3] != null) {
      const ou = ou25FromPct(pcts[3]);
      if (ou) markets.ou25 = ou;
    }
    if (pcts[4] != null) {
      const btts = bttsFromPct(pcts[4]);
      if (btts) markets.btts = btts;
    }
    if (score) Object.assign(markets, marketsFromScore(...score.split('-').map((n) => n.trim())));
    Object.assign(markets, mapWave6Tip(call.replace(/^The Ghost:\s*/i, ''), teams.home, teams.away));
    add(fixtures, teams.home, teams.away, kickoff || null, markets);
  }
  return finish(fixtures);
}

export function parseSkorizma(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="r row g-f"/i)) {
    const label = decodeHtml(row.match(/class="mt"[^>]*>([^<]+)/)?.[1] || '');
    const parts = label.split(/\s+-\s+/);
    if (parts.length < 2) continue;
    const ft = decodeHtml(row.match(/data-l="FT Pred\."[^>]*>([^<]+)/)?.[1] || '');
    const tip = decodeHtml(row.match(/FT:<\/i>\s*([1X2])/i)?.[1] || '');
    const conf = pctNum(row.match(/<span>(\d+)%<\/span>/)?.[1]);
    const markets = {};
    if (tip) Object.assign(markets, mapWave6Tip(tip, parts[0], parts[1], conf || 0.58));
    if (ft) Object.assign(markets, marketsFromScore(...ft.replace(/\s+/g, '').split('-')));
    add(fixtures, parts[0], parts[1], null, markets);
  }
  return finish(fixtures);
}

export function parseWaveBets(html) {
  const fixtures = [];
  const raw = unescapeFlight(html);
  const re = /"home"\s*:\s*\{\s*"name"\s*:\s*"([^"]+)"[\s\S]{0,400}?"away"\s*:\s*\{\s*"name"\s*:\s*"([^"]+)"[\s\S]{0,400}?"kickoff_utc"\s*:\s*"([^"]+)"[\s\S]{0,800}?"probs_1x2"\s*:\s*\{\s*"model"\s*:\s*\{\s*"H"\s*:\s*([\d.]+)\s*,\s*"D"\s*:\s*([\d.]+)\s*,\s*"A"\s*:\s*([\d.]+)/g;
  let match;
  while ((match = re.exec(raw))) {
    const markets = oneXtwoMarkets(match[4], match[5], match[6]);
    add(fixtures, match[1], match[2], match[3], markets);
  }
  if (!fixtures.length) {
    const text = textOf(html);
    const rowRe = /(\d{1,2}:\d{2})\s+(.{2,40}?)\s+v\s+(.{2,40}?)\s+(\d+)%\s+(\d+)%\s+(\d+)%/g;
    while ((match = rowRe.exec(text))) {
      add(fixtures, match[2], match[3], null, oneXtwoMarkets(match[4], match[5], match[6]));
    }
  }
  return finish(fixtures);
}

export function parseBetaider(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const names = namesFrom(row, /class="teamchip[^"]*"[\s\S]*?<span>([^<]+)<\/span>/g);
    if (names.length < 2) continue;
    const aria = decodeHtml(row.match(/aria-label="Home\s+([\d.]+)%,\s*draw\s+([\d.]+)%,\s*away\s+([\d.]+)%"/i) || []);
    const score = decodeHtml(row.match(/data-l="Score">([^<]+)/)?.[1] || '');
    const ou = pctNum(row.match(/data-l="O2.5">([^<]+)/)?.[1]);
    const btts = pctNum(row.match(/data-l="BTTS">([^<]+)/)?.[1]);
    const markets = {};
    if (aria[1]) Object.assign(markets, oneXtwoMarkets(aria[1], aria[2], aria[3]));
    if (score && /\d/.test(score)) Object.assign(markets, marketsFromScore(...score.split('-').map((n) => n.trim())));
    if (ou != null) {
      const mapped = ou25FromPct(ou);
      if (mapped) markets.ou25 = mapped;
    }
    if (btts != null) {
      const mapped = bttsFromPct(btts);
      if (mapped) markets.btts = mapped;
    }
    add(fixtures, names[0], names[1], null, markets);
  }
  return finish(fixtures);
}

export function parseEuroFootballPicks(html) {
  const fixtures = [];
  let data;
  try {
    data = JSON.parse(html);
  } catch {
    return [];
  }
  for (const row of data.matches || []) {
    const markets = {};
    Object.assign(markets, oneXtwoMarkets(row.p_home, row.p_draw, row.p_away));
    const ou = ou25FromPct(row.p_over25);
    const btts = bttsFromPct(row.p_btts);
    if (ou) markets.ou25 = ou;
    if (btts) markets.btts = btts;
    add(fixtures, row.home, row.away, row.kickoff, markets, { league: row.league || null });
  }
  return finish(fixtures);
}

export function parseKingCorrectScore(html) {
  const fixtures = [];
  for (const card of blocks(html, /href="\/[^"]+-vs-[^"]+"/i)) {
    const names = namesFrom(card, /font-semibold[^"]*">([^<]+)<\/span>/g);
    const score = textOf(card).match(/(\d)\s*[–-]\s*(\d)/);
    const pcts = textOf(card).match(/(\d+)%\s*\/\s*(\d+)%\s*\/\s*(\d+)%/);
    if (names.length < 2) continue;
    const markets = {};
    if (pcts) Object.assign(markets, oneXtwoMarkets(pcts[1], pcts[2], pcts[3]));
    if (score) Object.assign(markets, marketsFromScore(score[1], score[2]));
    add(fixtures, names[0], names[1], null, markets);
  }
  return finish(fixtures);
}

export function parseFootballPredictionBet(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const names = namesFrom(row, /class="tm"[\s\S]*?<span>([^<]+)<\/span>/g);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(textOf(row));
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1] || row.match(/data-utc="([^"]+)"/)?.[1];
    if (kickoff && Date.parse(kickoff) < Date.now() - 36e5) continue;
    const score = decodeHtml(row.match(/class="num"[^>]*>(\d+\s*-\s*\d+)/)?.[1] || textOf(row).match(/\b(\d-\d)\b/)?.[1] || '');
    if (!teams || !score) continue;
    add(fixtures, teams.home, teams.away, kickoff, marketsFromScore(...score.split('-').map((n) => n.trim())));
  }
  return finish(fixtures);
}

export function parseTuringStats(html) {
  const fixtures = [];
  for (const card of blocks(html, /<li class="flex flex-col/i)) {
    const names = namesFrom(card, /truncate[^"]*">([^<]+)<\/span>/g).filter((name) => !/^\d+$/.test(name));
    const pick = decodeHtml(card.match(/AI pick:\s*([^<]+)/)?.[1] || '');
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    const scores = namesFrom(card, /tabular-nums[^"]*"[^>]*>(\d+)<\/span>/g);
    if (names.length < 2) continue;
    const pickName = pick.split('·')[0].trim();
    const prob = pctNum(pick.match(/(\d+)%/)?.[1]);
    const markets = mapWave6Tip(pickName === 'Draw' ? 'X' : pickName, names[0], names[1], prob || 0.58);
    if (scores.length >= 2) Object.assign(markets, marketsFromScore(scores[0], scores[1]));
    add(fixtures, names[0], names[1], kickoff, markets);
  }
  return finish(fixtures);
}

export function parseBlessing5g(html) {
  const fixtures = [];
  for (const row of blocks(html, /<tr data-id=/i)) {
    const names = namesFrom(row, /class="t nw">([^<]+)/g);
    const yes = pctNum(row.match(/YES[\s\S]*?(\d+)%/)?.[1] || [...row.matchAll(/(\d+)%/g)][0]?.[1]);
    const no = pctNum([...row.matchAll(/(\d+)%/g)][1]?.[1]);
    const kickoff = unixKickoff(row.match(/data-ko="(\d+)"/)?.[1]);
    if (names.length < 2 || yes == null) continue;
    const pickYes = no == null ? yes >= 50 : yes > no;
    add(fixtures, names[0], names[1], kickoff, {
      btts: {
        pick: pickYes ? 'yes' : 'no',
        probability: (pickYes ? yes : no || 100 - yes) / 100,
        probs: { yes: yes / 100, no: (no != null ? no : 100 - yes) / 100 },
      },
    });
  }
  return finish(fixtures);
}

export function parseOddSlot(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const names = namesFrom(row, /class="team-cell"[^>]*>(?:<img[^>]*>)?([^<]+)/g);
    const tip = decodeHtml(row.match(/class="prediction-badge"[^>]*>([^<]+)/)?.[1] || '');
    const href = row.match(/\/(\d{1,2}-[a-z]{3}-\d{4})\//i)?.[1];
    const chance = pctNum(textOf(row.match(/chance-badge[\s\S]*?<\/span>/)?.[0] || '').match(/(\d+)/)?.[1]);
    if (names.length < 2 || !tip) continue;
    add(fixtures, names[0], names[1], href || null, mapWave6Tip(tip, names[0], names[1], chance || 0.58));
  }
  return finish(fixtures);
}

export function parseGoalPrediction(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="[^"]*pred-row-wrapper/i)) {
    if (/\bFT\b/.test(row.slice(0, 400)) && /text-ft/.test(row)) continue;
    const names = namesFrom(row, /class="s-name"[^>]*>([^<]+)/g);
    const pick = decodeHtml(row.match(/AI Pick:[\s\S]*?<span[^>]*>([^<]+)/)?.[1] || textOf(row).match(/AI Pick:\s*([0-9X]{1,2}\s*-\s*\d+%)/)?.[1] || '');
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const tip = pick.match(/^([12X]|1X|X2|12)/)?.[1] || pick;
    const prob = pctNum(pick.match(/(\d+)%/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parsePitchPrediction(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="card block/i)) {
    const href = card.match(/href="\/en\/predictions\/(\d{4}-\d{2}-\d{2})\//)?.[1];
    const names = namesFrom(card, /class="truncate">([^<]+)<\/span>/g).slice(-2);
    const pcts = [...textOf(card).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    if (names.length < 2 || pcts.length < 3) continue;
    add(fixtures, names[0], names[1], href ? `${href}T12:00:00Z` : null, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
  }
  return finish(fixtures);
}

export function parseFootballSignal(html) {
  const fixtures = [];
  for (const card of blocks(html, /<article class="mcard/i)) {
    if (!/tag--free/.test(card) && !/class="call/.test(card)) continue;
    const names = namesFrom(card, /class="team__name">([^<]+)/g);
    const call = decodeHtml(card.match(/class="call[^"]*">([^<]+)/)?.[1] || '');
    const conf = pctNum(textOf(card.match(/class="conf"[\s\S]*?<\/span>/)?.[0] || '').match(/(\d+)/)?.[1]);
    if (names.length >= 2 && call) add(fixtures, names[0], names[1], null, mapWave6Tip(call, names[0], names[1], conf || 0.58));
  }
  return finish(fixtures);
}

export function parseTipsterPlus(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/aria-label="Chances of each result:\s*([^"]+)"/g)) {
    const label = decodeHtml(match[1]);
    const pcts = [...label.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const before = html.slice(Math.max(0, match.index - 1800), match.index);
    const labeled = label.match(/^(.*)\s+(\d+)%\s*,\s*Draw\s+(\d+)%\s*,\s*(.*)\s+(\d+)%$/i);
    const kickoff = before.match(/datetime="([^"]+)"/)?.[1];
    if (labeled) add(fixtures, labeled[1], labeled[4], kickoff, oneXtwoMarkets(labeled[2], labeled[3], labeled[5]));
    else {
      const names = namesFrom(before, /class="name"[^>]*>([^<]+)/g);
      if (names.length >= 2 && pcts.length >= 3) add(fixtures, names.at(-2), names.at(-1), kickoff, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
    }
  }
  return finish(fixtures);
}

export function parseProvaPicks(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="pc-m"/i)) {
    const names = namesFrom(card, /class="pc-team"[\s\S]*?<span>([^<]+)<\/span>/g);
    const tip = decodeHtml(card.match(/class="pc-sel"[\s\S]*?<span>([^<]+)/)?.[1] || '');
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    const prob = pctNum(textOf(card).match(/(\d+)%/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseMetisFootball(html) {
  const fixtures = [];
  for (const card of blocks(html, /href="\/match\/[^"]+"/i)) {
    const href = card.match(/^([^"]+)/)?.[1] || '';
    const date = href.match(/(\d{4}-\d{2}-\d{2})$/)?.[1];
    const names = namesFrom(card, /lg:inline">([^<]+)<\/span>/g);
    const pcts = [...card.matchAll(/>(\d+)%</g)].map((m) => Number(m[1])).slice(-3);
    if (names.length < 2 || pcts.length < 3) continue;
    add(fixtures, names[0], names[1], date ? `${date}T12:00:00Z` : null, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
  }
  return finish(fixtures);
}

export function parseVitisport(html) {
  const fixtures = [];
  for (const row of String(html).split(/class=['"]livescore-match-row['"]/i).slice(1)) {
    const names = namesFrom(row, /livescore-team-name'>([^<]+)|livescore-team-name">([^<]+)/g);
    const teams = names.length >= 2 ? names : [...row.matchAll(/livescore-team-name['"]>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    if (teams.length < 2) continue;
    const values = [...row.matchAll(/prob-head['"]>(1|X|2)<[\s\S]*?prob-val['"]>(\d+)%/g)];
    const map = Object.fromEntries(values.map((m) => [m[1], Number(m[2])]));
    const score = decodeHtml(row.match(/livescore-score-combined['"][^>]*>([^<]+)/)?.[1] || '');
    const tip = decodeHtml(row.match(/tip-indicator-circle['"][^>]*>([^<]+)/)?.[1] || '');
    const kickoff = row.match(/data-time=['"]([^'"]+)/)?.[1];
    const markets = {};
    if ([map['1'], map.X, map['2']].every(Number.isFinite)) Object.assign(markets, oneXtwoMarkets(map['1'], map.X, map['2']));
    if (tip) Object.assign(markets, mapWave6Tip(tip, teams[0], teams[1]));
    if (score && /\d/.test(score)) Object.assign(markets, marketsFromScore(...score.split('-').map((n) => n.trim())));
    add(fixtures, teams[0], teams[1], kickoff, markets);
  }
  return finish(fixtures);
}

export function parseRedScores(html) {
  const fixtures = [];
  for (const block of blocks(html, /<tbody/i)) {
    const names = namesFrom(block, /class="table-blue_team">([^<]+)/g);
    const links = namesFrom(block, /<a[^>]*>([^<]+)<\/a>/g);
    const tip = links.find((item) => /gols|over|under|\+|-/i.test(item) && !/%/.test(item) && !/^-?\d+$/.test(item));
    const prob = pctNum(links.find((item) => /%/.test(item)));
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], null, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseCorrectScoreNet(html) {
  const fixtures = [];
  for (const card of blocks(html, /cs-rd-match-card/i)) {
    const home = decodeHtml(card.match(/cs-field-team--home[\s\S]*?<strong>([^<]+)/)?.[1] || '');
    const away = decodeHtml(card.match(/cs-field-team--away[\s\S]*?<strong>([^<]+)/)?.[1] || '');
    const pick = decodeHtml(card.match(/cs-field-number[^>]*>([^<]+)/)?.[1] || '');
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (home && away && pick) add(fixtures, home, away, kickoff, marketsFromScore(...pick.split('-').map((n) => n.trim())));
  }
  return finish(fixtures);
}

export function parseGoalMu(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (cells.length < 3) continue;
    const teams = splitTeams(cells[0].replace(/\s+v\s+/i, ' vs '));
    if (!teams) continue;
    add(fixtures, teams.home, teams.away, null, mapWave6Tip(cells[2], teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseFootballXray(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="match"/i)) {
    const names = namesFrom(card, /class="name">([^<]+)/g);
    const code = decodeHtml(card.match(/class="code">([^<]+)/)?.[1] || '');
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (names.length >= 2 && code) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(code, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseIddaaTahminleri(html) {
  const fixtures = [];
  const seen = new Set();
  for (const match of String(html).matchAll(/href="\/dr-iddaa\?kod=(\d+)"[\s\S]{0,400}?>([^<]+?)<!-- --> – <!-- -->([^<]+)<[\s\S]{0,500}?MS\s*([12X])/g)) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    add(fixtures, decodeHtml(match[2]), decodeHtml(match[3]), null, mapWave6Tip(match[4], match[2], match[3]));
  }
  if (!fixtures.length) {
    for (const match of String(html).matchAll(/>([^<]+?)<!-- --> – <!-- -->([^<]+)<[\s\S]{0,300}?MS\s*([12X])/g)) {
      add(fixtures, decodeHtml(match[1]), decodeHtml(match[2]), null, mapWave6Tip(match[3], match[1], match[2]));
    }
  }
  return finish(fixtures);
}

export function parseProPredictz(html) {
  const fixtures = [];
  const cleaned = String(html).replace(/<!--[\s\S]*?-->/g, '');
  for (const row of blocks(cleaned, /href="\/predictions\//i)) {
    const label = decodeHtml(row.match(/>([^<]*vs[^<]*)</i)?.[1] || '');
    const teams = splitTeams(label);
    const date = row.match(/(\d{2}-\d{2}-\d{4})/)?.[1];
    const tip = textOf(row).match(/(Over [\d.]+ Goals|Under [\d.]+ Goals)/i)?.[1];
    const prob = pctNum(textOf(row).match(/(\d+)\s*%/)?.[1]);
    const iso = date ? `${date.slice(6)}-${date.slice(3, 5)}-${date.slice(0, 2)}` : null;
    if (teams && tip) add(fixtures, teams.home, teams.away, iso ? `${iso}T12:00:00Z` : null, mapWave6Tip(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseFootballTipsKe(html) {
  const fixtures = [];
  const today = new Date();
  const stamp = `${String(today.getUTCDate()).padStart(2, '0')}/${String(today.getUTCMonth() + 1).padStart(2, '0')}/${today.getUTCFullYear()}`;
  for (const row of blocks(html, /class="tip-list-row"/i)) {
    const meta = decodeHtml(row.match(/tip-list-meta">([^<]+)/)?.[1] || '');
    if (meta && !meta.includes(stamp) && /\d{2}\/\d{2}\/\d{4}/.test(meta)) continue;
    const teams = splitTeams(decodeHtml(row.match(/tip-list-teams">([^<]+)/)?.[1] || ''));
    const tip = decodeHtml(row.match(/tip-list-prediction">(?:<span[^>]*>[^<]*<\/span>)?([^<]+)/)?.[1] || '').replace(/^Utabiri:\s*/i, '');
    if (teams && tip) add(fixtures, teams.home, teams.away, null, mapWave6Tip(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseSoccereco(html) {
  const fixtures = [];
  for (const row of blocks(html, /list-games-item/i)) {
    const home = decodeHtml(row.match(/class="home"[\s\S]*?class="teamname">([^<]+)/)?.[1] || '');
    const away = decodeHtml(row.match(/class="away"[\s\S]*?class="teamname">([^<]+)/)?.[1] || '');
    const tip = decodeHtml(row.match(/tipdisplay">([^<]+)/)?.[1] || '');
    const score = decodeHtml(row.match(/lastscore">([^<]+)/)?.[1] || '');
    const ou = textOf(row).match(/\b([OU])\b/)?.[1];
    const markets = mergeMarkets(
      mapWave6Tip(tip, home, away),
      ou === 'O' ? mapWave6Tip('Over 2.5', home, away) : ou === 'U' ? mapWave6Tip('Under 2.5', home, away) : {},
      score && /\d/.test(score) ? marketsFromScore(...score.split(':').map((n) => n.trim())) : {},
    );
    add(fixtures, home, away, unixKickoff(row.match(/data-date="(\d+)"/)?.[1]), markets);
  }
  return finish(fixtures);
}

export function parseTipStadium(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="row prow/i)) {
    const label = decodeHtml(row.match(/aria-label="([^"]+)"/)?.[1] || '');
    const parsed = label.match(/^(.*) versus (.*), tip ([^,]+), odds ([^,]+), confidence (\d+)/i);
    const home = decodeHtml(row.match(/p-home[\s\S]*?class="tn">([^<]+)/)?.[1] || parsed?.[1]);
    const away = decodeHtml(row.match(/p-away[\s\S]*?class="tn">([^<]+)/)?.[1] || parsed?.[2]);
    const tip = decodeHtml(row.match(/class="p-tip">([^<]+)/)?.[1] || parsed?.[3] || '');
    const kickoff = row.match(/dateTime="([^"]+)"/i)?.[1];
    const prob = pctNum(parsed?.[5]);
    add(fixtures, home, away, kickoff, mapWave6Tip(tip, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseFalconScores(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="daily-card"/i)) {
    const names = namesFrom(card, /team-name-block"><span>([^<]+)/g);
    const pick = decodeHtml(card.match(/daily-card-link[\s\S]*?<span>([^<]+)<\/span>\s*<strong>/)?.[1] || '');
    if (names.length < 2 || !pick || /^preview$/i.test(pick) || pick === names[0]) continue;
    const result = pick.split(/\s+and\s+/i)[0];
    const goals = pick.match(/([+-]\s*\d(?:\.\d)?)\s*goals/i)?.[1];
    const markets = mergeMarkets(
      mapWave6Tip(result, names[0], names[1]),
      goals ? mapWave6Tip(goals, names[0], names[1]) : {},
    );
    add(fixtures, names[0], names[1], null, markets);
  }
  return finish(fixtures);
}

export function parsePunterScore(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="fm-fx /i)) {
    const names = namesFrom(row, /<b>([^<]+)<\/b>/g);
    const tip = decodeHtml(row.match(/data-c="([^"]+)"/)?.[1] || row.match(/<b>([^<]+)<\/b>/)?.[1] || '');
    const pick = decodeHtml(row.match(/Our tip[\s\S]*?<b>([^<]+)/)?.[1] || tip);
    const prob = pctNum(row.match(/data-p="(\d+)"/)?.[1]);
    const kickoff = unixKickoff(row.match(/data-ts="(\d+)"/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(pick, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseSupaPicks(html) {
  const fixtures = parsePunterScore(html);
  for (const card of blocks(html, /class="svt/i)) {
    const names = namesFrom(card, /<b>([^<]+)<\/b>/g);
    const pick = decodeHtml(card.match(/svt-pick[\s\S]*?<b>([^<]+)/)?.[1] || '');
    if (names.length >= 2 && pick) add(fixtures, names[0], names[1], null, mapWave6Tip(pick.replace(/^CS\s*/i, ''), names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseVictoryScores(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="tip-card/i)) {
    const names = namesFrom(card, /font-weight-bold text-dark">([^<]+)/g);
    const badges = namesFrom(card, /<div class="badge"[^>]*>\s*([^<]+)\s*<\/div>/g);
    const tip = badges.at(-1) || textOf(card).match(/\b(1X|X2|12|[12X]|Over [\d.]+|Under [\d.]+)\b/)?.[1];
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], null, mapWave6Tip(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseBetperaNetwork(html) {
  const fixtures = [];
  const rows = String(html).split(/<tr[\s>]/i).slice(1);
  for (let i = 0; i < rows.length; i++) {
    const vsCell = [...rows[i].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1])).find((cell) => /\svs\s/i.test(cell));
    const teams = splitTeams(vsCell || '');
    if (!teams) continue;
    const next = textOf(rows[i + 1] || '');
    if (!/^Pick\b/i.test(next) && !/\bPick\b/.test(next)) continue;
    const tip = next.replace(/^Pick\s*/i, '').trim().split(/\s+/).at(-1);
    const home = teams.home.replace(/^.*?>/, '').replace(/^[A-Z]{3,}\s+/, '').trim();
    add(fixtures, home, teams.away, null, mapWave6Tip(tip, home, teams.away));
  }
  return finish(fixtures);
}

export function parseSoccerLegit(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="block group"/i)) {
    const names = namesFrom(card, /<p class="font-medium[^"]*">([^<]+)<\/p>/g);
    const tip = decodeHtml(card.match(/>Tip<[\s\S]*?<span[^>]*>([^<]+)<\/span>/)?.[1] || '');
    const prob = pctNum(textOf(card).match(/Prob[\s\S]{0,40}?(\d+)%/)?.[1] || textOf(card).match(/(\d+)%/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], null, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parsePitchPredictionsJson(html) {
  const fixtures = [];
  const raw = unescapeFlight(html);
  const re = /"home_team"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"[\s\S]{0,200}?"away_team"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"[\s\S]{0,250}?"datetime"\s*:\s*"([^"]+)"[\s\S]{0,900}?"1x2"\s*:\s*\{\s*"home"\s*:\s*([\d.]+)\s*,\s*"draw"\s*:\s*([\d.]+)\s*,\s*"away"\s*:\s*([\d.]+)/g;
  let match;
  while ((match = re.exec(raw))) {
    add(fixtures, match[1], match[2], match[3], oneXtwoMarkets(match[4], match[5], match[6]));
  }
  return finish(fixtures);
}

export function parseFreeWinningTips(html) {
  const fixtures = parsePitchPredictionsJson(html);
  for (const row of blocks(html, /class="match-row"/i)) {
    const home = decodeHtml(row.match(/team-home[\s\S]*?team-name">([^<]+)/)?.[1] || '');
    const away = decodeHtml(row.match(/team-away[\s\S]*?team-name">([^<]+)/)?.[1] || '');
    const tip = decodeHtml(row.match(/badge-label">TIP<\/span>\s*<span class="badge-val">([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/PROB\.%<\/span>\s*<span class="badge-val">([^<]+)/)?.[1]);
    if (home && away && tip) add(fixtures, home, away, null, mapWave6Tip(tip, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseGrandPredict(html) {
  const fixtures = [];
  for (const row of String(html).matchAll(/aria-label="([^"]+ vs [^"]+)"[\s\S]{0,1800}?border-\[#66BD50\][^>]*>([^<]+)</g)) {
    const teams = splitTeams(decodeHtml(row[1]));
    if (teams) add(fixtures, teams.home, teams.away, null, mapWave6Tip(decodeHtml(row[2]), teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseBaoPredictions(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="at-match-card"/i)) {
    const label = decodeHtml(card.match(/aria-label="([^"]+)"/)?.[1] || '');
    const teams = splitTeams(label);
    const tip = decodeHtml(card.match(/at-tip-pick">([^<]+)/)?.[1] || '');
    const kickoff = card.match(/data-kickoff-utc="([^"]+)"/)?.[1];
    const prob = pctNum(card.match(/at-conf-pill[^>]*>(\d+)%/)?.[1]);
    if (teams && tip) add(fixtures, teams.home, teams.away, kickoff, mapWave6Tip(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseAllJackpot(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const match = decodeHtml(row.match(/pt-td-match">([^<]+)/)?.[1] || '');
    const teams = splitTeams(match);
    const tip = decodeHtml(row.match(/pt-pred[^"]*">([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/pt-conf">([^<]+)/)?.[1]);
    if (teams && tip) add(fixtures, teams.home, teams.away, null, mapWave6Tip(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseBetzentra(html) {
  const fixtures = [];
  const parts = String(html).split(/text-brand-soft">Tip</i);
  for (let i = 1; i < parts.length; i++) {
    const before = parts[i - 1].slice(-4500);
    const card = parts[i].slice(0, 800);
    const names = namesFrom(before, /text-ink-text">([^<]+)/g).filter((name) => !/^\d/.test(name) && !/^\d{1,2}:\d{2}$/.test(name));
    const tip = decodeHtml(card.match(/font-bold text-ink-4">([^<]+)/)?.[1] || card.match(/font-bold[^>]*>([^<]+)/)?.[1] || '');
    if (names.length >= 2 && tip) add(fixtures, names.at(-2), names.at(-1), null, mapWave6Tip(tip, names.at(-2), names.at(-1)));
  }
  return finish(fixtures);
}

export function parseFooteo(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="match-card"/i)) {
    const names = namesFrom(card, /class="team-name">([^<]+)/g);
    const tip = decodeHtml(card.match(/class="tip-badge">([^<]+)/)?.[1] || '');
    const prob = pctNum(textOf(card.match(/gauge-label[\s\S]*?<\/div>/)?.[0] || '').match(/(\d+)/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], null, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseWinDrawTips(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="mrow/i)) {
    if (/s-ft|class="st ft"/.test(row.slice(0, 180))) continue;
    const names = namesFrom(row, /class="tm"[\s\S]*?<span>([^<]+)<\/span>/g);
    const tip = decodeHtml(row.match(/class="tip"><b>([^<]+)/)?.[1] || '');
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const prob = pctNum(row.match(/class="pc[^"]*">(\d+)%/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseMegaGoalBet(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="mgb-mc-link"/i)) {
    const teams = splitTeams(decodeHtml(card.match(/mgb-mc-teams">([^<]+)/)?.[1] || ''));
    const tip = decodeHtml(card.match(/mgb-tip[^"]*">([^<]+)/)?.[1] || '');
    const href = card.match(/\/predictions\/(\d{4}-\d{2}-\d{2})\//)?.[1];
    if (!teams || !tip) continue;
    if (/AH\s*-0\.5\b/.test(tip)) {
      add(fixtures, teams.home, teams.away, href ? `${href}T12:00:00Z` : null, mapWave6Tip(tip.includes(teams.home) ? '1' : '2', teams.home, teams.away));
    } else if (/AH/.test(tip)) {
      add(fixtures, teams.home, teams.away, href ? `${href}T12:00:00Z` : null, mapWave6Tip(tip.includes(teams.away) ? '2' : '1', teams.home, teams.away));
    } else {
      add(fixtures, teams.home, teams.away, href ? `${href}T12:00:00Z` : null, mapWave6Tip(tip, teams.home, teams.away));
    }
  }
  return finish(fixtures);
}

export function parseSureGoalBet(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="sgb-home-match"/i)) {
    if (!/data-state="upcoming"/.test(row.slice(0, 250))) continue;
    const home = decodeHtml(row.match(/data-home="([^"]+)"/)?.[1] || '');
    const away = decodeHtml(row.match(/data-away="([^"]+)"/)?.[1] || '');
    const tip = decodeHtml(row.match(/OUR TIP:\s*([^<]+)/)?.[1] || '');
    const kickoff = unixKickoff(row.match(/data-ts="(\d+)"/)?.[1]);
    add(fixtures, home, away, kickoff, mapWave6Tip(tip, home, away));
  }
  return finish(fixtures);
}

export function parseGeekinco(html) {
  const fixtures = [];
  for (const card of String(html).split(/Tip \(\d+%\)/i).slice(0, -1)) {
    const window = card.slice(-1800);
    const names = namesFrom(window, /<div>\s*([^<]+?)\s*<\/div>/g).filter((name) => name && !/^(vs|W|D|L)$/i.test(name));
    const tipMatch = String(html).slice(card.length).match(/Tip \((\d+)%\)[\s\S]{0,120}?font-size: 18px;">([^<]+)/);
    if (names.length >= 2 && tipMatch) {
      add(fixtures, names.at(-2), names.at(-1), null, mapWave6Tip(tipMatch[2], names.at(-2), names.at(-1), pctNum(tipMatch[1]) || 0.58));
    }
  }
  for (const row of String(html).split(/Today Sure Bets/i)[1]?.split(/class="row m-0 border"/i).slice(1) || []) {
    const game = decodeHtml(row.match(/pr-3">([^<]+)/)?.[1] || '');
    const teams = splitTeams(game.replace(/\s+-\s+/, ' vs '));
    const tip = decodeHtml(row.match(/<b>([^<]+)<\/b>/)?.[1] || '');
    if (teams && tip) add(fixtures, teams.home, teams.away, null, mapWave6Tip(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseTipsBible(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="tb-match /i)) {
    if (/pr-lock|ts-fin|data-status="finished"/.test(row.slice(0, 300))) continue;
    const names = namesFrom(row, /class="tb-tname">([^<]+)/g);
    const vh = decodeHtml(row.match(/class="tb-vh">([^<]+)/)?.[1] || '');
    const kickoff = unixKickoff(row.match(/data-kickoff="(\d+)"/)?.[1]);
    const ft = vh.match(/Full-time result:\s*([^;]+)/i)?.[1] || '';
    const ou = vh.match(/Total goals:\s*([^;]+)/i)?.[1] || '';
    const btts = vh.match(/Both teams to score:\s*(Yes|No)/i)?.[1];
    const home = names[0];
    const away = names[1];
    if (!home || !away) continue;
    const markets = mergeMarkets(
      mapWave6Tip(ft, home, away),
      mapWave6Tip(ou, home, away),
      btts ? mapWave6Tip(`BTTS ${btts}`, home, away) : {},
    );
    add(fixtures, home, away, kickoff, markets);
  }
  return finish(fixtures);
}

export function parseAiNetwork(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="fixture-card/i)) {
    const names = namesFrom(card, /class="team-name">([^<]+)/g);
    const tip = decodeHtml(card.match(/tip-badge[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(card.match(/(\d+)%/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], null, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseSharpModels(html) {
  const fixtures = [];
  for (const card of blocks(html, /sm-gamecard"/i)) {
    if (!/Home<\/small>/.test(card) || /NBA|NFL|NHL/.test(card.slice(0, 200))) continue;
    const title = decodeHtml(card.match(/sm-gamecard__title">([^<]+)/)?.[1] || '');
    const teams = splitTeams(title);
    const pcts = [...card.matchAll(/sm-gamecard__pct">(\d+)%/g)].map((m) => Number(m[1]));
    const ts = unixKickoff(card.match(/data-sm-tz-ts="(\d+)"/)?.[1]);
    if (!teams || pcts.length < 2) continue;
    const draw = Math.max(0, 100 - pcts[0] - pcts[1]);
    add(fixtures, teams.home, teams.away, ts, oneXtwoMarkets(pcts[0], draw, pcts[1]));
  }
  return finish(fixtures);
}

export function parseAiFootballUk(html) {
  const fixtures = [];
  for (const card of blocks(html, /data-ma-cta="prediction-card"/i)) {
    const label = decodeHtml(card.match(/aria-label="([^"]+)"/)?.[1] || '');
    const teams = splitTeams(label.split(':')[0]);
    const kickoff = card.match(/dateTime="([^"]+)"/i)?.[1];
    const pick = decodeHtml(card.match(/Pick:[\s\S]*?<strong[^>]*>([^<]+)/)?.[1] || '');
    const pcts = [...textOf(card).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const markets = {};
    if (pcts.length >= 3) Object.assign(markets, oneXtwoMarkets(pcts.at(-3), pcts.at(-2), pcts.at(-1)));
    Object.assign(markets, mapWave6Tip(pick, teams?.home, teams?.away));
    if (teams) add(fixtures, teams.home, teams.away, kickoff, markets);
  }
  return finish(fixtures);
}

export function parseTypersi(html) {
  const votes = new Map();
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (!cells.some((cell) => /piłka nożna/i.test(cell))) continue;
    const game = cells.find((cell) => /\s-\s/.test(cell));
    const teams = splitTeams((game || '').replace(/\s+-\s+/, ' vs '));
    const tip = cells.find((cell) => /^[12xX]$/.test(cell));
    if (!teams || !tip) continue;
    const key = `${teams.home}|${teams.away}`;
    const bucket = votes.get(key) || { home: teams.home, away: teams.away, picks: [] };
    bucket.picks.push(tip.toUpperCase());
    votes.set(key, bucket);
  }
  const fixtures = [];
  for (const row of votes.values()) {
    const counts = { '1': 0, X: 0, '2': 0 };
    for (const pick of row.picks) counts[pick] = (counts[pick] || 0) + 1;
    const winner = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    add(fixtures, row.home, row.away, null, mapWave6Tip(winner, row.home, row.away));
  }
  return finish(fixtures);
}

export function parsePronosticDuFoot(html) {
  const fixtures = [];
  for (const card of blocks(html, /class='trend-box/i)) {
    const home = decodeHtml(card.match(/data-team-home='([^']+)'/)?.[1] || '');
    const away = decodeHtml(card.match(/data-team-away='([^']+)'/)?.[1] || '');
    const type = card.match(/data-trend-type='([^']+)'/)?.[1] || '';
    const date = card.match(/data-date='([^']+)'/)?.[1];
    const kickoff = date ? `${date.replace(' ', 'T')}:00Z` : null;
    let tip = '';
    if (type === 'under_2_5') tip = 'Under 2.5';
    else if (type === 'over_2_5') tip = 'Over 2.5';
    else continue;
    add(fixtures, home, away, kickoff, mapWave6Tip(tip, home, away));
  }
  return finish(fixtures);
}

export function parseMintscore(html) {
  const fixtures = [];
  const section = String(html).split(/Upcoming fixtures with model probabilities/i)[1] || html;
  for (const card of blocks(section, /href="\/matches\/\d+"/i)) {
    const names = namesFrom(card, /font-display text-lg font-semibold[^"]*">([^<]+)/g);
    const pcts = [...card.matchAll(/>(\d+)%</g)].map((m) => Number(m[1])).slice(0, 3);
    const btts = pctNum(textOf(card).match(/BTTS\s+(\d+)%/)?.[1]);
    if (names.length < 2 || pcts.length < 3) continue;
    const markets = oneXtwoMarkets(pcts[0], pcts[1], pcts[2]);
    if (btts != null) {
      const mapped = bttsFromPct(btts);
      if (mapped) markets.btts = mapped;
    }
    add(fixtures, names[0], names[1], null, markets);
  }
  for (const row of String(html).matchAll(/href="\/matches\/\d+"[\s\S]{0,500}?text-bone\/90[^>]*>([^<]+)<!-- --> <span[^>]*>vs<\/span> <!-- -->([^<]+)<[\s\S]{0,250}?text-flag">([^<]+)</g)) {
    add(fixtures, decodeHtml(row[1]), decodeHtml(row[2]), null, mapWave6Tip(decodeHtml(row[3]), row[1], row[2]));
  }
  return finish(fixtures);
}

export function parseVegaSport(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="prediction-card"/i)) {
    const names = namesFrom(card, /<strong>([^<]+)<\/strong>/g).filter((name) => !/^\d/.test(name) && !/%/.test(name));
    const href = card.match(/\/today\/(\d{4}-\d{2}-\d{2})\//)?.[1];
    const market = decodeHtml(card.match(/market-label">\s*Market:\s*([^<]+)/i)?.[1] || '');
    const tip = decodeHtml(card.match(/pick-label">Tip<\/span>\s*<strong>([^<]+)/)?.[1] || '');
    const prob = pctNum(card.match(/probability-label[\s\S]*?<b>(\d+)%/)?.[1]);
    if (names.length < 2 || !tip) continue;
    let mapped = tip;
    if (/btts/i.test(market)) mapped = /^y/i.test(tip) ? 'BTTS Yes' : 'BTTS No';
    else if (/2\.5/.test(market)) mapped = tip.startsWith('+') || /over/i.test(tip) ? 'Over 2.5' : 'Under 2.5';
    else if (/1\.5/.test(market)) mapped = tip.startsWith('+') || /over/i.test(tip) ? 'Over 1.5' : 'Under 1.5';
    else if (/double/i.test(market)) mapped = tip;
    else if (/draw/i.test(market)) mapped = 'X';
    add(fixtures, names[0], names[1], href ? `${href}T12:00:00Z` : null, mapWave6Tip(mapped, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseDimers(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="prediction-card dm-card"/i)) {
    const names = namesFrom(card, /<span>(?:<!--.*?-->)*([^<]+?)(?:<!--.*?-->)*<\/span>/g)
      .map((name) => name.replace(/<!--.*?-->/g, '').trim())
      .filter((name) => name && !/%/.test(name));
    const clean = namesFrom(card.replace(/<!--[\s\S]*?-->/g, ''), /<span>([^<]+)<\/span>/g);
    const teams = clean.length >= 2 ? clean : names;
    const pcts = [...card.matchAll(/prediction-card__probability">([\d.]+)%/g)].map((m) => Number(m[1]));
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (teams.length < 2 || pcts.length < 2) continue;
    const draw = Math.max(0, 100 - pcts[0] - pcts[1]);
    add(fixtures, teams[0], teams[1], kickoff, oneXtwoMarkets(pcts[0], draw, pcts[1]));
  }
  return finish(fixtures);
}

export function parseChampSquads(html) {
  const fixtures = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (const table of String(html).split(/<table[\s>]/i).slice(1)) {
    if (!/Kick-off \(WAT\)/.test(table) || !/Market chance/.test(table)) continue;
    for (const row of table.split(/<tr[\s>]/i).slice(1)) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
      if (cells.length < 3) continue;
      const teams = splitTeams(cells[0].replace(/\s+v\s+/i, ' vs '));
      const when = cells[1];
      const day = when.match(/(\d{1,2})\s+Dec/i);
      if (day && Number(day[1]) < 23) continue;
      if (!teams) continue;
      add(fixtures, teams.home, teams.away, null, mapWave6Tip(cells[2], teams.home, teams.away));
    }
  }
  void today;
  return finish(fixtures);
}

export function parseOddVora(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="npm"/i)) {
    if (/class="sc">\s*\d/.test(row)) continue;
    const names = namesFrom(row, /<b>([^<]+)<\/b>/g);
    const tip = decodeHtml(row.match(/data-c="([^"]+)"/)?.[1] || '');
    const prob = pctNum(row.match(/data-p="(\d+)"/)?.[1]);
    const kickoff = unixKickoff(row.match(/data-ts="(\d+)"/)?.[1]);
    if (names.length >= 2 && tip) add(fixtures, names[0], names[1], kickoff, mapWave6Tip(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseUtabiri(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="mrow mrow-upcoming"/i)) {
    const names = namesFrom(row, /class="team-name">([^<]+)/g);
    const pcts = [...row.matchAll(/<b>(\d+)%<\/b>/g)].map((m) => Number(m[1]));
    const kickoff = row.match(/data-kick="([^"]+)"/)?.[1];
    if (names.length >= 2 && pcts.length >= 3) add(fixtures, names[0], names[1], kickoff, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
  }
  return finish(fixtures);
}

export function parsePredictium(html) {
  const fixtures = [];
  const upcoming = String(html).split(/Recent results/i)[0];
  for (const item of upcoming.split(/<li[\s>]/i).slice(1)) {
    const label = decodeHtml(item.match(/<a[^>]*>([^<]+)<\/a>/)?.[1] || '');
    const teams = splitTeams(label.replace(/\s+[–-]\s+/, ' vs '));
    const date = item.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
    const pcts = [...textOf(item).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    if (teams && pcts.length >= 3) add(fixtures, teams.home, teams.away, date ? `${date}T12:00:00Z` : null, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
  }
  return finish(fixtures);
}

export function parseBetweysureFixed(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="prediction-card(?:\s[^"]*)?"/i).slice(1)) {
    const names = namesFrom(card, /team-name-label[^>]*>([^<]+)/g);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(textOf(card).replace(/\s+VS\s+/i, ' vs '));
    const tip = decodeHtml(card.match(/pred-tip-selection[^>]*>([^<]+)/)?.[1] || '');
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, kickoff, mapWave6Tip(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseBetwizadFixed(html) {
  const fixtures = [];
  const seen = new Set();
  const re = /match-details\/[^"'/]+\/[^"'/]+\/(\d{4}-\d{2}-\d{2})\/([^"'/]+)-vs-([^"'/]+)\/(\d+)/g;
  let match;
  while ((match = re.exec(html))) {
    const id = match[4];
    if (seen.has(id)) continue;
    const start = html.lastIndexOf('<tr', match.index);
    const end = html.indexOf('</tr>', match.index);
    if (start < 0 || end < 0) continue;
    const row = html.slice(start, end);
    if (!row.includes(`/${id}`)) continue;
    seen.add(id);
    const home = titleCaseSlug(match[2]);
    const away = titleCaseSlug(match[3]);
    const circles = [...row.matchAll(/class="circle-container[^"]*"[^>]*>([\s\S]*?)<\/div>/g)]
      .map((m) => textOf(m[1]))
      .filter(Boolean);
    const pcts = circles.filter((item) => /^\d+(?:\.\d+)?%$/.test(item)).map((item) => Number(item.replace('%', '')));
    const tip = [...circles].reverse().find((item) => !/%$/.test(item) && !/^\d+\.\d+$/.test(item));
    const markets = {};
    if (pcts.length >= 3) Object.assign(markets, oneXtwoMarkets(pcts[0], pcts[1], pcts[2]));
    if (tip) Object.assign(markets, mapWave6Tip(tip, home, away));
    add(fixtures, home, away, `${match[1]}T12:00:00Z`, markets);
  }
  return finish(fixtures);
}

async function fetchPages(urls, timeoutMs = 12000) {
  const pages = await mapPool(urls, Math.min(4, urls.length || 1), async (url) => {
    try {
      return await fetchRemote(url, { timeoutMs, retries: 0 });
    } catch {
      return '';
    }
  });
  return pages.filter(Boolean);
}

export async function pullGoalMu() {
  const index = await fetchRemote('https://www.goal.mu/predictions/', { timeoutMs: 12000, retries: 0 });
  const href = index.match(/https?:\/\/www\.goal\.mu\/predictions\/\d+\/football-betting-tips-today-[^"' ]+\.html/i)?.[0]
    || index.match(/\/predictions\/\d+\/football-betting-tips-today-[^"' ]+\.html/i)?.[0];
  if (!href) throw new Error('Goal.mu daily tips link missing');
  const url = href.startsWith('http') ? href : `https://www.goal.mu${href}`;
  const html = await fetchRemote(url, { timeoutMs: 12000, retries: 0 });
  const fixtures = parseGoalMu(html);
  if (!fixtures.length) throw new Error('Goal.mu returned no fixtures');
  return fixtures;
}

export async function pullVegaSport() {
  const pages = await fetchPages([
    'https://vegasport.live/btts_ng',
    'https://vegasport.live/double-chance-predictions-today',
    'https://vegasport.live/over-2-5-goals-prediction',
    'https://vegasport.live/over_1_5_goals',
    'https://vegasport.live/draws',
  ]);
  const fixtures = finish(pages.flatMap((page) => parseVegaSport(page)));
  if (!fixtures.length) throw new Error('VegaSport returned no fixtures');
  return fixtures;
}

export async function pullOddVora() {
  const pages = await fetchPages([
    'https://www.oddvora.com/predictions',
    'https://www.oddvora.com/predictions/tomorrow',
  ]);
  const fixtures = finish(pages.flatMap((page) => parseOddVora(page)));
  if (!fixtures.length) throw new Error('OddVora returned no fixtures');
  return fixtures;
}

export async function pullSharpModels() {
  const pages = await fetchPages([
    'https://sharpmodels.com/',
    'https://sharpmodels.com/soccer/england/premier-league',
    'https://sharpmodels.com/soccer/england/championship',
    'https://sharpmodels.com/soccer/spain/laliga',
    'https://sharpmodels.com/soccer/italy/serie-a',
  ], 12000);
  const fixtures = finish(pages.flatMap((page) => parseSharpModels(page)));
  if (!fixtures.length) throw new Error('SharpModels returned no fixtures');
  return fixtures;
}

export async function pullPronosticDuFoot() {
  const pages = await fetchPages([
    'https://pronosticdufoot.com/aujourd-hui/',
    'https://pronosticdufoot.com/demain/',
  ], 15000);
  const fixtures = finish(pages.flatMap((page) => parsePronosticDuFoot(page)));
  if (!fixtures.length) throw new Error('Pronostic du Foot returned no fixtures');
  return fixtures;
}

export { titleCaseSlug, kickoffFromDateTime };
