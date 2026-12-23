import { decodeHtml, stripTags } from './http.mjs';
import { fixture, parseIso, probs1x2 } from './picks.mjs';
import {
  absUrl,
  allInner,
  bttsFromPct,
  inner,
  marketsFromScore,
  marketsFromTip,
  mergeMarkets,
  oneXtwo,
  ou25FromPct,
  pctNum,
  probsFromOdds,
  pushFixture,
  splitTeams,
  textOf,
  uniqueLinks,
  unixKickoff,
} from './htmlparse.mjs';

function cleanName(value) {
  return textOf(String(value || '').replace(/^[^<]*>/, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function add(list, home, away, kickoff, markets, extra) {
  const cleanHome = cleanName(home);
  const cleanAway = cleanName(away);
  if (!cleanHome || !cleanAway || cleanHome.length > 60 || cleanAway.length > 60) return;
  if (!markets || !Object.keys(markets).length) return;
  pushFixture(list, cleanHome, cleanAway, kickoff, markets, extra);
}

function firstMatch(html, re) {
  return String(html || '').match(re);
}

export function parseTempoTips(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="game"/i).slice(1)) {
    const teams = [...row.matchAll(/class="nm">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const probs = [...row.matchAll(/class="t">(\d+)/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/class="tip">([^<]+)/)?.[1] || '');
    if (teams.length < 2) continue;
    const markets = {};
    const one = probs.length >= 3 ? probs1x2(probs[0], probs[1], probs[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1]));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseBettingTipsToday(html) {
  const fixtures = [];
  for (const row of String(html).split(/class=['"]fullgame['"]/i).slice(1)) {
    const name = decodeHtml(row.match(/itemprop=['"]name['"] content=['"]([^'"]+)/)?.[1] || '');
    const teams = splitTeams(name);
    const tip = decodeHtml(row.match(/spantip[^>]*>([^<]+)/)?.[1] || '');
    const conf = pctNum(row.match(/confidence of\s+(\d+)/i)?.[1]);
    const kickoff = row.match(/Posted at ([0-9:-]+ [0-9:]+) GMT/)?.[1];
    if (!teams) continue;
    add(fixtures, teams.home, teams.away, kickoff ? `${kickoff.replace(' ', 'T')}:00Z` : null, marketsFromTip(tip, teams.home, teams.away, conf || 0.58));
  }
  return fixtures;
}

export function parseR2Bet(html) {
  const fixtures = [];
  for (const card of String(html).split(/<article[\s>]/i).slice(1)) {
    if (!/Pick:/i.test(card)) continue;
    const pick = decodeHtml(card.match(/Pick:\s*<span[^>]*>([^<]+)/i)?.[1] || '');
    const slug = card.match(/data-link="[^"]+\/([^"/]+)-vs-([^"/]+)"/i);
    const names = slug
      ? [slug[1].replace(/-/g, ' '), slug[2].replace(/-/g, ' ')]
      : [...card.matchAll(/<p>([^<]{2,40})<\/p>/g)].map((m) => decodeHtml(m[1])).filter((name) => !/odds|pick/i.test(name));
    if (names.length < 2 || !pick) continue;
    add(fixtures, names[0], names[1], null, marketsFromTip(pick, names[0], names[1]));
  }
  return fixtures;
}

export function parseConfirmBets(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (cells.length < 5) continue;
    const game = cells.find((cell) => /\svs\.?\s/i.test(cell));
    const teams = splitTeams(game);
    const tip = cells[cells.length - 1];
    if (!teams || /outcome/i.test(tip)) continue;
    add(fixtures, teams.home, teams.away, null, marketsFromTip(tip, teams.home, teams.away));
  }
  return fixtures;
}

export function parseKickoff(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[^>]*ko-awp-row-data/i).slice(1)) {
    const desc = decodeHtml(row.match(/data-teamdesc="([^"]+)"/)?.[1] || '');
    const teams = splitTeams(desc.replace(/\sv\s/i, ' vs '));
    const names = [...row.matchAll(/ko-awp-cell-team-names"><div class="">([^<]+)<\/div><div class="">([^<]+)/g)][0];
    const home = names?.[1] || teams?.home;
    const away = names?.[2] || teams?.away;
    const pickName = decodeHtml(row.match(/ko-awp-prediction-market-name[\s\S]*?<span class="ko-mobile-hide">([^<]+)/)?.[1] || '');
    const pct = pctNum(row.match(/ko-acca-value-dial-graphic-text">(\d+)/)?.[1]);
    const kickoff = unixKickoff(row.match(/data-date="(\d+)"/)?.[1]);
    if (!home || !away) continue;
    add(fixtures, home, away, kickoff, marketsFromTip(pickName, home, away, pct || 0.58));
  }
  return fixtures;
}

export function parseMeritPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="tt-r"/i).slice(1)) {
    const home = decodeHtml(row.match(/class="hm"><b>([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/class="aw"><b>([^<]+)/)?.[1]);
    const tip = decodeHtml(row.match(/class="tip[^"]*">([^<]+)/)?.[1] || '');
    const href = row.match(/href="([^"]+)"/)?.[1] || '';
    const date = href.match(/\/(\d{4}-\d{2}-\d{2})\//)?.[1];
    add(fixtures, home, away, date ? `${date}T12:00:00Z` : null, marketsFromTip(tip, home, away));
  }
  return fixtures;
}

export function parseFootballPredictionsCom(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="fp-hub-card"/i).slice(1)) {
    const title = decodeHtml(card.match(/"name":"([^"]+ vs [^"]+)"/)?.[1] || card.match(/>([^<]+ vs [^<]+) Prediction/)?.[1]);
    const teams = splitTeams(title);
    const foot = textOf(card.match(/fp-hub-card-foot[\s\S]*?<\/div>/)?.[0] || '');
    const pred = foot.match(/Prediction:\s*([0-9]+-[0-9]+)\s*([A-Za-z]+)?/i);
    const kickoff = card.match(/"startDate":"([^"]+)"/)?.[1] || unixKickoff(card.match(/data-ko="(\d+)"/)?.[1]);
    if (!teams) continue;
    const markets = pred ? marketsFromScore(pred[1].split('-')[0], pred[1].split('-')[1]) : marketsFromTip(foot, teams.home, teams.away);
    add(fixtures, teams.home, teams.away, kickoff, markets);
  }
  return fixtures;
}

export function parseOmnibet(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="odds-match"/i).slice(1)) {
    const home = decodeHtml(row.match(/odds-match__team--home[\s\S]*?<span>([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/odds-match__team--away[\s\S]*?<span>([^<]+)/)?.[1]);
    const chances = [...row.matchAll(/odds-match__chance[^>]*>([\d.]+)/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/odds-pred-short">([^<]+)/)?.[1] || '');
    const href = row.match(/\/(\d{2}-[a-z]{3}-\d{4})\//i)?.[1];
    const one = chances.length >= 2 ? oneXtwo(chances[0], Math.max(0, 100 - chances[0] - chances[1]), chances[1]) : null;
    const markets = {};
    if (one) markets['1x2'] = one;
    const tipNorm = /away/i.test(tip) ? 'away' : /home|gazda/i.test(tip) ? 'home' : /draw|egal/i.test(tip) ? 'draw' : tip;
    Object.assign(markets, marketsFromTip(tipNorm, home, away));
    add(fixtures, home, away, href ? parseOmniDate(href) : null, markets);
  }
  return fixtures;
}

function parseOmniDate(value) {
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const match = String(value).match(/(\d{2})-([a-z]{3})-(\d{4})/i);
  if (!match) return null;
  return `${match[3]}-${months[match[2].toLowerCase()]}-${match[1]}T12:00:00Z`;
}

export function parseOddsFlow(html) {
  const fixtures = [];
  for (const row of String(html).split(/<li[^>]*data-match=/i).slice(1)) {
    const home = decodeHtml(row.match(/<span class="text-gray-300">([^<]+)<\/span>\s*(?:<bdi[\s\S]*?<\/bdi>\s*)?<span class="text-gray-600">vs<\/span>\s*<span class="text-gray-300">([^<]+)/)?.[1]
      || row.match(/<span class="text-gray-300">([^<]+)<\/span>/)?.[1]);
    const away = decodeHtml(row.match(/<span class="text-gray-600">vs<\/span>\s*<span class="text-gray-300">([^<]+)/)?.[1]
      || [...row.matchAll(/<span class="text-gray-300">([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]))[1]);
    const kickoff = row.match(/data-kickoff="([^"]+)"/)?.[1];
    const pred = textOf(row);
    const parsed = pred.match(/Pre-match:\s*(.+?) win ([\d.]+)% · draw ([\d.]+)% · (.+?) ([\d.]+)% · over 2.5 goals ([\d.]+)% · both teams to score ([\d.]+)%/i);
    if (!home || !away) continue;
    const markets = {};
    if (parsed) {
      const one = oneXtwo(parsed[2], parsed[3], parsed[5]);
      if (one) markets['1x2'] = one;
      const ou = ou25FromPct(parsed[6]);
      const btts = bttsFromPct(parsed[7]);
      if (ou) markets.ou25 = ou;
      if (btts) markets.btts = btts;
    }
    add(fixtures, home, away, kickoff, markets);
  }
  return fixtures;
}

export function parseProbaPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/data-prediction-row="true"/i).slice(1)) {
    const label = decodeHtml(row.match(/aria-label="Show likeliest scores and goals for ([^"]+)"/)?.[1] || '');
    const labeled = splitTeams(label.replace(/\sv\s/i, ' vs '));
    const home = decodeHtml(row.match(/pt-home[\s\S]*?class="truncate">([^<]+)/)?.[1]) || labeled?.home;
    const away = decodeHtml(row.match(/pt-away[\s\S]*?class="truncate">([^<]+)/)?.[1]) || labeled?.away;
    const titles = [...row.matchAll(/title="([^"]+)"/g)].map((m) => decodeHtml(m[1]));
    const pickTitle = titles.find((title) => /to win|draw ·/i.test(title));
    const over25 = titles.find((title) => /over 2\.5/i.test(title));
    const btts = titles.find((title) => /both teams to score/i.test(title));
    const bar = [...row.matchAll(/pt-bar-[hda]" style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const markets = {};
    const one = bar.length >= 3 ? oneXtwo(bar[0], bar[1], bar[2]) : null;
    if (one) markets['1x2'] = one;
    if (pickTitle) Object.assign(markets, marketsFromTip(pickTitle, home, away, pctNum(pickTitle.match(/([\d.]+)%/)?.[1])));
    if (over25) {
      const ou = ou25FromPct(over25.match(/([\d.]+)%/)?.[1]);
      if (ou) markets.ou25 = ou;
    }
    if (btts) {
      const yes = bttsFromPct(btts.match(/([\d.]+)%/)?.[1]);
      if (yes) markets.btts = yes;
    }
    add(fixtures, home, away, kickoff, markets);
  }
  return fixtures;
}

export function parseScoreOrion(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="pan5DW_row/i).slice(1)) {
    const names = [...row.matchAll(/pan5DW_match[\s\S]*?<span>([^<]+)<\/span>/g)];
    const spans = [...row.matchAll(/<span>([^<]{2,40})<\/span>/g)].map((m) => decodeHtml(m[1])).filter((name) => !/^(FT|HT|v)$/i.test(name));
    const home = decodeHtml(row.match(/pan5DW_match[\s\S]*?<span>([^<]+)<\/span>[\s\S]*?<span class="sr-only"> v <\/span>[\s\S]*?<span>([^<]+)<\/span>/)?.[1]) || spans[0];
    const away = decodeHtml(row.match(/pan5DW_match[\s\S]*?<span class="sr-only"> v <\/span>[\s\S]*?<span>([^<]+)<\/span>/)?.[1]) || spans[1];
    const aria = decodeHtml(row.match(/aria-label="([^"]+draw[^"]+)"/)?.[1] || '');
    const pcts = [...aria.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const href = row.match(/href="\/match\/[^"]+-(\d{4}-\d{2}-\d{2})-/)?.[1];
    const pick = decodeHtml(row.match(/pan5DW_picks[\s\S]*?<b>([^<]+)<\/b>/)?.[1] || '');
    const markets = {};
    if (pcts.length >= 3) {
      const one = oneXtwo(pcts[0], pcts[1], pcts[2]);
      if (one) markets['1x2'] = one;
    }
    Object.assign(markets, marketsFromTip(pick, home, away));
    add(fixtures, home, away, href ? `${href}T12:00:00Z` : null, markets);
  }
  return fixtures;
}

export function parseClubElo(html) {
  const fixtures = [];
  const parts = String(html).split(/data-live-status-game-id="/i).slice(1);
  for (const part of parts) {
    const kickoff = part.match(/data-utc-time='([^']+)'/)?.[1];
    const home = decodeHtml(part.match(/<a href="\/[^"]+">[\s\S]*?<span class="min641">([^<]+)/)?.[1] || part.match(/<a href="\/([^"]+)">/g)?.[1]);
    const homePct = pctNum(part.match(/<span class="min1081">([\d.]+)<\/span>/)?.[1]);
    const drawPct = pctNum(part.match(/rowspan="2"><span class="min1081">([\d.]+)<\/span>/)?.[1]);
    const next = part.split(/<tr[\s>]/i)[1] || '';
    const away = decodeHtml(next.match(/<span class="min641">([^<]+)/)?.[1]);
    const awayPct = pctNum(next.match(/<span class="min1081">([\d.]+)<\/span>/)?.[1]);
    const one = oneXtwo(homePct, drawPct, awayPct);
    add(fixtures, home, away, kickoff, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseEloFootball(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="fixture"/i).slice(1)) {
    const teams = [...row.matchAll(/club\.php\?clubid=\d+">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const pcts = [...row.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const date = row.match(/(\d{2})\/(\d{2})/) ;
    if (teams.length < 2) continue;
    const home = pcts[0];
    const away = pcts[1];
    const draw = Number.isFinite(home) && Number.isFinite(away) ? Math.max(0, 100 - home - away) : null;
    const one = oneXtwo(home, draw, away);
    const kickoff = date ? `2026-${date[2]}-${date[1]}T12:00:00Z` : null;
    add(fixtures, teams[0], teams[1], kickoff, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseScoreProb(html) {
  const fixtures = [];
  for (const row of String(html).split(/<details[^>]*sp-hub-fixture/i).slice(1)) {
    const label = decodeHtml(row.match(/aria-label="([^"]+ vs [^"]+)"/)?.[1] || '');
    const teams = splitTeams(label);
    const kickoff = row.match(/data-kickoff="([^"]+)"/)?.[1];
    const panel = row.match(/data-panel="([^"]+)"/)?.[1];
    const markets = {};
    if (panel) {
      try {
        const json = JSON.parse(Buffer.from(panel, 'base64').toString('utf8'));
        if (json.top_pick === 'H') markets['1x2'] = { pick: 'home', probability: 0.58 };
        if (json.top_pick === 'D') markets['1x2'] = { pick: 'draw', probability: 0.58 };
        if (json.top_pick === 'A') markets['1x2'] = { pick: 'away', probability: 0.58 };
        const ou = ou25FromPct(json.over_pct);
        const btts = bttsFromPct(json.btts_yes_pct);
        if (ou) markets.ou25 = ou;
        if (btts) markets.btts = btts;
      } catch {
        // Ignore malformed panel payloads.
      }
    }
    const oc = textOf(row.match(/sp-r2-oc[\s\S]*?<\/div>/)?.[0] || '');
    const pcts = [...oc.matchAll(/(\d+)\s*%/g)].map((m) => Number(m[1]));
    if (pcts.length >= 3) {
      const one = oneXtwo(pcts[0], pcts[1], pcts[2]);
      if (one) markets['1x2'] = one;
    }
    if (teams) add(fixtures, teams.home, teams.away, kickoff, markets);
  }
  return fixtures;
}

export function parseBankerTips(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="pred-row/i).slice(1)) {
    const teams = row.match(/pred-teams[\s\S]*?<span>([^<]+)<\/span>\s*<span>([^<]+)<\/span>/);
    const kickoff = row.match(/dateTime="([^"]+)"/)?.[1] || unixKickoff(row.match(/data-kickoff="(\d+)"/)?.[1]);
    const signal = textOf(row.match(/class="sig"[\s\S]*?<\/span>/)?.[0] || row.match(/pred-signals[\s\S]*?<\/div>/)?.[0] || '');
    if (!teams) continue;
    if (/no strong signal/i.test(signal) && !/xG/i.test(row)) continue;
    const pct = pctNum(signal.match(/(\d+)%/)?.[1]);
    const markets = marketsFromTip(signal.replace(/\d+%/g, ''), teams[1], teams[2], pct || 0.58);
    add(fixtures, teams[1], teams[2], kickoff, markets);
  }
  return fixtures;
}

export function parsePeakyBet(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="pkb-row"/i).slice(1)) {
    const teams = [...row.matchAll(/pkb-team__name">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const probs = [...row.matchAll(/pkb-p__l">([1X2])<\/span>(\d+)/g)];
    const map = Object.fromEntries(probs.map((m) => [m[1], Number(m[2])]));
    const tip = decodeHtml(row.match(/pkb-tip">([^<]+)/)?.[1] || '');
    if (teams.length < 2) continue;
    const markets = {};
    const one = oneXtwo(map['1'], map.X, map['2']);
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1]));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseSoccerBets(html) {
  const fixtures = [];
  const re = /href="\/match\/[^"]+"[^>]*>([^<]+vs[^<]+prediction: model odds ([^,<]+)\s+([\d.]+),\s*draw\s+([\d.]+),\s*([^,<]+)\s+([\d.]+),\s*most likely score\s*(\d+)\s*[–-]\s*(\d+))/gi;
  for (const match of String(html).matchAll(re)) {
    const teams = splitTeams(decodeHtml(match[1]).replace(/\s+prediction:.*$/i, ''));
    const one = probsFromOdds(match[3], match[4], match[6]);
    const markets = {};
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromScore(match[7], match[8]));
    const odds = {
      homeWin: Number(match[3]),
      draw: Number(match[4]),
      awayWin: Number(match[6]),
    };
    if (teams) add(fixtures, teams.home, teams.away, null, markets, { odds });
  }
  return fixtures;
}

export function parseXgoalsPro(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="xd-r"/i).slice(1)) {
    const home = decodeHtml(row.match(/class="tm h"[\s\S]*?<span>([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/class="tm"(?! h)[\s\S]*?<span>([^<]+)/)?.[1] || row.match(/class="tm"[\s\S]*?<span>([^<]+)<\/span>\s*<\/a>\s*<\/div>/)?.[1]);
    const aria = decodeHtml(row.match(/xd-hda[^>]*(?:aria-label|title)="([^"]+)"/)?.[1] || '');
    const pcts = [...(aria || textOf(row)).matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    const kickoffTime = row.match(/xd-t"><b>(\d{1,2}:\d{2})/)?.[1];
    add(fixtures, home, away, kickoffTime ? null : null, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseSoccerStatsIe(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="mrow mrow2"/i).slice(1)) {
    if (/mhead/.test(row.slice(0, 40))) continue;
    const teams = [...row.matchAll(/<span><img[^>]*>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/class="hpk"><b>([^<]+)/)?.[1] || '');
    const pcts = [...row.matchAll(/<small>(\d+)%<\/small>/g)].map((m) => Number(m[1]));
    const kickoff = unixKickoff(row.match(/data-ko="(\d+)"/)?.[1]);
    if (teams.length < 2) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1]));
    add(fixtures, teams[0], teams[1], kickoff, markets);
  }
  return fixtures;
}

export function parseBetalzer(html) {
  const fixtures = [];
  for (const row of String(html).split(/<li[^>]*class="mrow"/i).slice(1)) {
    const teams = [...row.matchAll(/tm__n"[^>]*>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const aria = decodeHtml(row.match(/pbar[^>]*aria-label="([^"]+)"/)?.[1] || '');
    const pcts = [...aria.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (teams.length >= 2) add(fixtures, teams[0], teams[1], null, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseZort(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    if (!/fx-match/.test(row)) continue;
    const home = decodeHtml(row.match(/fx-team--home">([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/fx-team--away">(?:<span class="fx-vs">vs<\/span>)?\s*([^<]+)/)?.[1]);
    const kickoff = row.match(/fx-kickoff" datetime="([^"]+)"/)?.[1];
    const p1 = pctNum(row.match(/data-label="1"[\s\S]*?>(\d+)%/)?.[1]);
    const px = pctNum(row.match(/data-label="X"[\s\S]*?>(\d+)%/)?.[1]);
    const p2 = pctNum(row.match(/data-label="2"[\s\S]*?>(\d+)%/)?.[1]);
    const goals = textOf(row.match(/fx-goals[\s\S]*?<\/td>/)?.[0] || '');
    const btts = textOf(row.match(/fx-btts[\s\S]*?<\/td>/)?.[0] || '');
    const markets = {};
    const one = oneXtwo(p1, px, p2);
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(goals, home, away));
    if (/yes/i.test(btts)) markets.btts = { pick: 'yes', probability: (pctNum(btts.match(/(\d+)%/)?.[1]) || 58) / 100 };
    if (/no/i.test(btts)) markets.btts = { pick: 'no', probability: (pctNum(btts.match(/(\d+)%/)?.[1]) || 58) / 100 };
    add(fixtures, home, away, kickoff, markets);
  }
  return fixtures;
}

export function parseMatchProbs(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="report-card"/i).slice(1)) {
    const fixtureText = textOf(card.match(/report-card-fixture[\s\S]*?<\/div>/)?.[0] || card);
    const teams = splitTeams(fixtureText);
    const pcts = [...card.matchAll(/prob-value">(\d+)%/g)].map((m) => Number(m[1]));
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (teams) add(fixtures, teams.home, teams.away, null, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseAccuratePredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="trow"/i).slice(1)) {
    if (/thead/.test(row.slice(0, 30))) continue;
    const label = decodeHtml(row.match(/class="teams"[^>]*>([^<]+)/)?.[1] || '');
    const teams = splitTeams(label);
    const tip = decodeHtml(row.match(/data-tip="([^"]+)"/)?.[1] || '');
    const prob = pctNum(row.match(/data-pp="([^"]+)"/)?.[1]);
    const nums = [...textOf(row).matchAll(/\b(\d{1,2})\b/g)].map((m) => Number(m[1]));
    if (!teams) continue;
    const markets = {};
    if (nums.length >= 3) {
      const one = oneXtwo(nums[0], nums[1], nums[2]);
      if (one) markets['1x2'] = one;
    }
    Object.assign(markets, marketsFromTip(tip, teams.home, teams.away, prob || 0.58));
    add(fixtures, teams.home, teams.away, null, markets);
  }
  return fixtures;
}

export function parseFootyMath(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="trow"/i).slice(1)) {
    const teams = [...row.matchAll(/class="t-team"[\s\S]*?>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/class="t-tip"><b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/data-conf="([^"]+)"/)?.[1] || row.match(/t-prob[\s\S]*?<b>(\d+)%/)?.[1]);
    const kickoff = row.match(/data-utc="([^"]+)"/)?.[1];
    if (teams.length < 2) continue;
    add(fixtures, teams[0], teams[1], kickoff, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
  }
  return fixtures;
}

export function parseSafeOdds(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="crow"/i).slice(1)) {
    const teams = [...row.matchAll(/class="ctm"[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/class="cpk"><b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/class="cp">(\d+)%/)?.[1]);
    const date = row.match(/data-day="(\d{8})"/)?.[1];
    if (teams.length < 2 || /no prediction/i.test(tip)) continue;
    const kickoff = date ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T12:00:00Z` : null;
    add(fixtures, teams[0], teams[1], kickoff, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
  }
  return fixtures;
}

export function parseSportAiRu(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="pm"/i).slice(1)) {
    const teams = [...card.matchAll(/class="t[^"]*"[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const pcts = [...card.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const pick = decodeHtml(card.match(/ppick">([^<]+)/)?.[1] || '');
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    const markets = {};
    if (one) markets['1x2'] = one;
    const score = pick.match(/(\d+)\s*:\s*(\d+)/);
    if (score) Object.assign(markets, marketsFromScore(score[1], score[2]));
    if (teams.length >= 2) add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseStatsBench(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const label = decodeHtml(row.match(/<a [^>]*>([^<]+vs[^<]+)<\/a>/i)?.[1] || '');
    const teams = splitTeams(label);
    const score = row.match(/<b>(\d+-\d+)<\/b>/);
    if (!teams || !score) continue;
    const [hg, ag] = score[1].split('-');
    add(fixtures, teams.home, teams.away, null, marketsFromScore(hg, ag));
  }
  return fixtures;
}

export function parsePredictVantage(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="vb-row/i).slice(1)) {
    const teams = splitTeams(textOf(row.match(/vb-teams[\s\S]*?<\/div>/)?.[0] || row));
    const market = decodeHtml(row.match(/vb-mkt[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/<b[^>]*>([\d.]+)%/)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, marketsFromTip(market, teams.home, teams.away, prob || 0.58));
  }
  return fixtures;
}

export function parsePronometre(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = splitTeams(textOf((row.match(/mix-teams[\s\S]*?<\/td>/)?.[0] || '').replace(/<small[\s\S]*/, '')));
    const tip = decodeHtml(row.match(/mix-pick[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/mix-chance">(\d+)%/)?.[1]);
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    if (!teams) continue;
    const tipNorm = /gagne/i.test(tip) ? tip.replace(/\s+gagne/i, '') : tip;
    add(fixtures, teams.home, teams.away, kickoff, marketsFromTip(tipNorm, teams.home, teams.away, prob || 0.58));
  }
  return fixtures;
}

export function parsePitchMaths(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = splitTeams(textOf((row.match(/pair-vis[\s\S]*?<\/td>/)?.[0] || '').replace(/<small[\s\S]*/, '')));
    const tip = decodeHtml(row.match(/vis-prediction[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/vis-pct">(\d+)%/)?.[1]);
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, kickoff, marketsFromTip(tip, teams.home, teams.away, prob || 0.58));
  }
  return fixtures;
}

export function parseTipsQuant(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="entry-do"/i).slice(1)) {
    const teams = [...row.matchAll(/fixture-do[\s\S]*?<span>(?:<span[^>]*>[^<]*<\/span>)?([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const names = [...row.matchAll(/<span>(?:<span class="monogram-do"[^>]*>[^<]*<\/span>)?([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/call-do"><b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/do-likelihood">(\d+)%/)?.[1]);
    const home = names[0] || teams[0];
    const away = names[1] || teams[1];
    add(fixtures, home, away, null, marketsFromTip(tip, home, away, prob || 0.58));
  }
  return fixtures;
}

export function parseTopSendedir(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = splitTeams(decodeHtml(row.match(/<b>([^<]+–[^<]+)<\/b>/)?.[1] || ''));
    const prob = pctNum(row.match(/<b>(\d+)%<\/b>/)?.[1]);
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, kickoff, { ou25: { pick: 'over', probability: (prob || 58) / 100 } });
  }
  return fixtures;
}

export function parsePicksBible(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    if (!/class="dmi"/.test(row)) continue;
    const teams = [...row.matchAll(/class="tn"><b>\s*([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/class="tip[^"]*"[^>]*>([^<]+)/)?.[1] || '');
    const ou = decodeHtml(row.match(/class="xp"><b>([^<]+)/)?.[1] || '');
    const btts = [...row.matchAll(/class="xp"><b>([^<]+)/g)].map((m) => decodeHtml(m[1]))[1];
    if (teams.length < 2) continue;
    const markets = mergeMarkets(marketsFromTip(tip, teams[0], teams[1]), marketsFromTip(ou, teams[0], teams[1]), marketsFromTip(btts, teams[0], teams[1]));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseTheyShoot(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = splitTeams(textOf(row.match(/<a [^>]*>[\s\S]*?<\/a>/)?.[0] || ''));
    const prob = pctNum(textOf(row).match(/(\d+)%/)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, { btts: { pick: (prob || 0) >= 50 ? 'yes' : 'no', probability: ((prob || 58) / 100) } });
  }
  return fixtures;
}

export function parseFootInsights(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/([\p{L}0-9 .'-]+ vs [\p{L}0-9 .'-]+) prediction,[^<]*Best Tip:\s*([^,<]+)/giu)) {
    const teams = splitTeams(decodeHtml(match[1]));
    const tip = decodeHtml(match[2]);
    if (!teams) continue;
    const markets = marketsFromTip(tip, teams.home, teams.away);
    if (!Object.keys(markets).length && / or /i.test(tip)) {
      Object.assign(markets, marketsFromTip('12', teams.home, teams.away));
    }
    add(fixtures, teams.home, teams.away, null, markets);
  }
  return fixtures;
}

export function parseSureFootball(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr class="pred-row/i).slice(1)) {
    const home = decodeHtml(row.match(/team-home">([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/team-away">([^<]+)/)?.[1]);
    const tip = decodeHtml(row.match(/tip-badge">([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/conf-label">(\d+)%/)?.[1] || row.match(/(\d+)% win probability/)?.[1]);
    add(fixtures, home, away, null, marketsFromTip(tip, home, away, prob || 0.58));
  }
  return fixtures;
}

export function parseUniquePredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    if (!/View match details/i.test(row)) continue;
    const names = [...row.matchAll(/class="truncate">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/uppercase tracking-wide text-brand">([^<]+)/)?.[1] || '')
      || textOf(row).match(/(Home Win|Away Win|Draw|Over [\d.]+ Goals|Under [\d.]+ Goals|Both Teams to Score[^<]{0,12})/i)?.[1];
    const odds = Number(row.match(/tabular-nums text-ink">([\d.]+)/)?.[1]);
    const prob = pctNum(textOf(row).match(/(\d+)\s*%/)?.[1]);
    if (names.length < 2 || !tip) continue;
    const extra = Number.isFinite(odds) ? { odds: { tip: odds } } : undefined;
    add(fixtures, names[0], names[1], null, marketsFromTip(tip, names[0], names[1], prob || 0.58), extra);
  }
  if (fixtures.length) return fixtures;
  const text = textOf(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+v\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,80}?(Home Win|Away Win|Draw|Over 2\.5 Goals|Under 2\.5 Goals|Both Teams to Score - Yes|Both Teams to Score - No)/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^.*?(?:Liga|League)\s+/i, ''), match[2], null, marketsFromTip(match[3], match[1], match[2]));
  }
  return fixtures;
}

export function parseFootballAnalytics(payload) {
  const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
  const fixtures = [];
  for (const row of data?.data || []) {
    add(fixtures, row.home_team, row.away_team, row.kickoff_utc, marketsFromTip(row.pick, row.home_team, row.away_team), { league: row.league });
  }
  return fixtures;
}

export function parseBetaWebMr(html) {
  const fixtures = [];
  for (const row of String(html).split(/<a[^>]*class="mr[\s"]/i).slice(1)) {
    const teams = [...row.matchAll(/class="tm[^"]*"[\s\S]*?<b>([^<]+)<\/b>/g)].map((m) => decodeHtml(m[1]));
    const aria = decodeHtml(row.match(/aria-label="Win chances: home ([\d.]+)%, draw ([\d.]+)%, away ([\d.]+)%"/)?.slice(1)?.join('|') || '');
    const pcts = [...(row.match(/aria-label="Win chances:[^"]+"/)?.[0] || '').matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/pk-tag">([^<]+)/)?.[1] || row.match(/data-c="([^"]+)"/)?.[1] || '');
    const prob = pctNum(row.match(/data-p="([^"]+)"/)?.[1]);
    if (teams.length < 2) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parse100Tip(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/data-b="([^"]+)"/g)) {
    try {
      const json = JSON.parse(decodeHtml(match[1]).replace(/&quot;/g, '"'));
      const home = json.n?.[0];
      const away = json.n?.[2];
      const one = oneXtwo(json.p?.[0], json.p?.[1], json.p?.[2]);
      const markets = {};
      if (one) markets['1x2'] = one;
      for (const item of json.k || []) {
        Object.assign(markets, marketsFromTip(item[1] || item[0], home, away, item[2]));
      }
      add(fixtures, home, away, null, markets);
    } catch {
      // Skip malformed embedded JSON.
    }
  }
  return fixtures;
}

export function parseBetaWebNpw(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="npw/i).slice(1)) {
    const teams = [...row.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => decodeHtml(m[1]));
    const aria = row.match(/aria-label="Win chances:[^"]+"/)?.[0] || '';
    const pcts = [...aria.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/Tip:\s*<span[^>]*>([^<]+)/)?.[1] || row.match(/Our pick<\/small>?<b>([^<]+)/)?.[1] || row.match(/data-c="([^"]+)"/)?.[1] || '');
    const prob = pctNum(row.match(/data-p="([^"]+)"/)?.[1] || row.match(/(\d+)%/)?.[1]);
    if (teams.length < 2) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseBetaWebFm(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="fm-fxw"/i).slice(1)) {
    const teams = [...row.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => decodeHtml(m[1]));
    const title = row.match(/title="Chance of each result[^"]+"/)?.[0] || '';
    const pcts = [...title.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/fm-fx-tip[\s\S]*?<b>([^<]+)/)?.[1] || row.match(/data-c="([^"]+)"/)?.[1] || '');
    const prob = pctNum(row.match(/data-p="([^"]+)"/)?.[1]);
    if (teams.length < 2) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseAmazingStakes(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="row /i).slice(1)) {
    const teams = [...row.matchAll(/class="tm"[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/class="pick[^"]*"><b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/class="pick[^"]*"[\s\S]*?<small[^>]*>(\d+)%/)?.[1]);
    const odds = [...row.matchAll(/<small>([1X2])<\/small>([\d.]+)/g)];
    if (teams.length >= 2) {
      const markets = marketsFromTip(tip, teams[0], teams[1], prob || 0.58);
      const extracted = {};
      if (odds.length >= 3) {
        const one = probsFromOdds(odds[0][2], odds[1][2], odds[2][2]);
        if (one) markets['1x2'] = one;
        extracted.homeWin = Number(odds[0][2]);
        extracted.draw = Number(odds[1][2]);
        extracted.awayWin = Number(odds[2][2]);
      }
      add(fixtures, teams[0], teams[1], null, markets, Object.keys(extracted).length ? { odds: extracted } : undefined);
    }
  }
  return fixtures;
}

export function parseFootyMind(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /([\p{L}0-9 .'-]{3,40})\s+v\s+([\p{L}0-9 .'-]{3,40}).{0,80}?((?:Over|Under|GG|NG|1X|X2|Home|Away)[^@]{0,30})\s*@[\d.]+\s+(\d+)%/giu;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^\d+\s+/, ''), match[2].replace(/\s+(?:Portugal|England|Spain|Italy|Germany|France|Scotland)\b.*$/i, ''), null, marketsFromTip(match[3], match[1], match[2], match[4]));
  }
  return fixtures;
}

export function parseZoraTips(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+vs\s+([A-Za-z0-9 .'-]{3,40})\s+((?:Over|Under|GG|BTTS|1X|X2)[^@]{0,30})\s*@[\d.]+\s+(\d+)%/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^.*League\s+/i, ''), match[2], null, marketsFromTip(match[3], match[1], match[2], match[4]));
  }
  return fixtures;
}

export function parseVerdict(html) {
  const fixtures = [];
  for (const row of String(html).split(/<div class="gp-row/i).slice(1)) {
    const teams = [...row.matchAll(/gp-row__team[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const aria = decodeHtml(row.match(/gp-split[^>]*aria-label="([^"]+)"/)?.[1] || '');
    const pcts = [...aria.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/gp-pick[\s\S]*?<b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/data-k="chance">(\d+)%/)?.[1]);
    if (teams.length < 2) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[0], teams[1], prob || 0.58));
    add(fixtures, teams[0], teams[1], null, markets);
  }
  return fixtures;
}

export function parseAllSportsPredict(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/"name":"([^"]+ vs [^"]+) - ([^"]+)"/g)) {
    const teams = splitTeams(decodeHtml(match[1]));
    if (teams) add(fixtures, teams.home, teams.away, null, marketsFromTip(decodeHtml(match[2]), teams.home, teams.away));
  }
  return fixtures;
}

export function parseGoodSport(html) {
  const fixtures = [];
  for (const card of String(html).split(/pt-cv-ifield/i).slice(1)) {
    const title = decodeHtml(card.match(/pt-cv-title[\s\S]*?<a [^>]*>([^<]+)/)?.[1] || '');
    const teams = splitTeams(title);
    const values = [...card.matchAll(/pt-cv-ctf-value">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    if (!teams || values.length < 16) continue;
    const data = values.slice(8);
    const markets = {};
    const one = oneXtwo(data[1], data[2], data[3]);
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(data[4], teams.home, teams.away));
    if (/^u/i.test(data[5])) markets.ou25 = { pick: 'under', probability: 0.58 };
    if (/^o/i.test(data[5])) markets.ou25 = { pick: 'over', probability: 0.58 };
    Object.assign(markets, marketsFromTip(data[6] === 'Yes' ? 'BTTS Yes' : data[6] === 'No' ? 'BTTS No' : data[6], teams.home, teams.away));
    add(fixtures, teams.home, teams.away, null, markets);
  }
  return fixtures;
}

export function parsePronosticiDomani(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[^>]*border-b/i).slice(1)) {
    const names = [...row.matchAll(/truncate">([^<]{2,40})<\/span>/g)].map((m) => decodeHtml(m[1]));
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const tip = textOf(row.match(/title="Pronostico[\s\S]*?<\/a>/i)?.[0] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], kickoff, marketsFromTip(tip, names[0], names[1], pctNum(tip.match(/(\d+)%/)?.[1])));
  }
  return fixtures;
}

export function parsePronosticosMx(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="mcard"/i).slice(1)) {
    const title = decodeHtml(card.match(/Pronóstico\s+([^<]+)/)?.[1] || '');
    const teams = splitTeams(title);
    const tip = decodeHtml(card.match(/class="pk">([^<]+)/)?.[1] || '');
    const prob = pctNum(card.match(/class="pr">(\d+)%/)?.[1]);
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, kickoff, marketsFromTip(tip, teams.home, teams.away, prob || 0.58));
  }
  return fixtures;
}

export function parseSureWin2Day(html) {
  const fixtures = [];
  for (const card of String(html).split(/<details class="pick"/i).slice(1)) {
    const teams = card.match(/class="teams"><span>([^<]+)<\/span><span>([^<]+)<\/span>/);
    const tip = decodeHtml(card.match(/tip-pick">([^<]+)/)?.[1] || '');
    const pcts = [...card.matchAll(/<b>(\d+)%<\/b>/g)].map((m) => Number(m[1]));
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (!teams) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketsFromTip(tip, teams[1], teams[2], pcts[0] || 0.58));
    const ou = card.match(/Over 2\.5 goals:\s*<b>(\d+)%/);
    if (ou) {
      const mapped = ou25FromPct(ou[1]);
      if (mapped) markets.ou25 = mapped;
    }
    add(fixtures, teams[1], teams[2], kickoff, markets);
  }
  return fixtures;
}

export function parseFootballTipsCo(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /([\p{L}0-9 .'-]{2,40})\s+-\s+([\p{L}0-9 .'-]{2,40})\s+([\p{L}0-9 .'-]+?) to win(?:\s+@\s+[\d.]+)?\s+(?:won\s+)?(\d+)%/giu;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^.*?\bFT\s+/i, ''), match[2], null, marketsFromTip(`${match[3]} to win`, match[1], match[2], match[4]));
  }
  return fixtures;
}

export function parseXgEdge(html) {
  const fixtures = [];
  for (const row of String(html).split(/data-match-filter-target="matchRow"/i).slice(1)) {
    const label = decodeHtml(row.match(/sr-only">([^<]+)</)?.[1] || '');
    const teams = splitTeams(label);
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const total = Number(row.match(/data-total="([\d.]+)"/)?.[1]);
    const markets = {};
    if (Number.isFinite(total)) markets.ou25 = { pick: total >= 2.5 ? 'over' : 'under', probability: 0.58 };
    if (teams) add(fixtures, teams.home, teams.away, kickoff, markets);
  }
  return fixtures;
}

export function parseKisure(html) {
  const fixtures = [];
  for (const row of String(html).split(/football-prediction-tip-row__main/i).slice(1)) {
    const teams = splitTeams(decodeHtml(row.match(/<em>([^<]+vs[^<]+)<\/em>/)?.[1] || ''));
    const tip = decodeHtml(row.match(/<strong>([^<]+)<\/strong>/)?.[1] || '');
    const pcts = [...row.matchAll(/>(\d+)%</g)].map((m) => Number(m[1]));
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    if (teams) {
      Object.assign(markets, marketsFromTip(tip, teams.home, teams.away));
      add(fixtures, teams.home, teams.away, null, markets);
    }
  }
  return fixtures;
}

export function parse4BetPredict(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+([A-Za-z0-9 .'-]{3,40})\s+(?:Today|Tomorrow)\s+TIP[S]?\s+(.+?)\s+ODD[S]?\s+([\d.]+)\s+PROB(?:ABILITY|\.)\s*([\d.]+)%/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^(?:Premier League|League One|Championship)\s+/i, ''), match[2], null, marketsFromTip(match[3], match[1], match[2], match[5]));
  }
  return fixtures;
}

export function parseDicasBet(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="match"/i).slice(1)) {
    const home = decodeHtml(row.match(/hostteam[\s\S]*?class="name">([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/guestteam[\s\S]*?class="name">([^<]+)/)?.[1]);
    const tip = decodeHtml(row.match(/class="type\d">([^<]+)/)?.[1] || '');
    const values = [...row.matchAll(/class="value[^"]*">(\d+)</g)].map((m) => Number(m[1]));
    const kickoff = row.match(/(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/)?.[1];
    const markets = {};
    const one = values.length >= 3 ? oneXtwo(values[0], values[1], values[2]) : null;
    if (one) markets['1x2'] = one;
    if (values.length >= 8) {
      const ou = ou25FromPct(values[7]);
      if (ou) markets.ou25 = ou;
    }
    if (values.length >= 10) {
      const btts = bttsFromPct(values[9]);
      if (btts) markets.btts = btts;
    }
    Object.assign(markets, marketsFromTip(tip, home, away));
    add(fixtures, home, away, kickoff ? `${kickoff.replace(' ', 'T')}:00Z` : null, markets);
  }
  return fixtures;
}

export function parseTipsAudit(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr class="ot-row/i).slice(1)) {
    const teams = [...row.matchAll(/ot-tn">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const pcts = [...row.matchAll(/ot-prob[^>]*>\s*(\d+)%/g)].map((m) => Number(m[1]));
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (teams.length >= 2) add(fixtures, teams[0], teams[1], kickoff, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseAdibet(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (cells.length < 4) continue;
    const teams = splitTeams(cells[1]);
    if (!teams) continue;
    const markets = mergeMarkets(marketsFromTip(cells[2], teams.home, teams.away), marketsFromTip(cells[3], teams.home, teams.away));
    add(fixtures, teams.home, teams.away, null, markets);
  }
  return fixtures;
}

export function parseGoalVertex(html) {
  const fixtures = [];
  for (const card of String(html).split(/<article class="match-card/i).slice(1)) {
    const teams = splitTeams(textOf(card.match(/teams-name[\s\S]*?<\/h3>/)?.[0] || card));
    const analysis = textOf(card);
    const parsed = analysis.match(/win probabilities:\s*(.+?)\s+([\d.]+)%,\s*(.+?)\s+([\d.]+)%,\s*draw\s+([\d.]+)%/i);
    const pick = analysis.match(/Our pick:\s*([^(]+)/i)?.[1];
    const markets = {};
    if (parsed) {
      const one = oneXtwo(parsed[2], parsed[5], parsed[4]);
      if (one) markets['1x2'] = one;
    }
    if (teams) {
      Object.assign(markets, marketsFromTip(pick, teams.home, teams.away));
      add(fixtures, teams.home, teams.away, null, markets);
    }
  }
  return fixtures;
}

export function parseEloFoot(html) {
  const fixtures = [];
  for (const row of String(html).split(/href="\/en\/prediction\/[^"]+\/[^"]+"/i).slice(1)) {
    const names = [...row.matchAll(/text-sm[^>]*>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const pcts = [...textOf(row).matchAll(/([1X2])\s*(\d+)\s*%/g)];
    const map = Object.fromEntries(pcts.map((m) => [m[1], Number(m[2])]));
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const one = oneXtwo(map['1'], map.X, map['2']);
    if (names.length >= 2) add(fixtures, names[0], names[1], kickoff, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseMrSuperTips(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const home = decodeHtml(row.match(/<span class="">([^<]+)<\/span>\s*<span class="text-ink-muted"[^>]*>v<\/span>\s*<span class="font-bold">([^<]+)/)?.[1]
      || '');
    const away = decodeHtml(row.match(/<span class="text-ink-muted"[^>]*>v<\/span>\s*<span class="font-bold">([^<]+)/)?.[1] || '');
    const labeled = splitTeams(textOf(row).replace(/\sv\s/i, ' vs '));
    const teams = home && away ? { home, away } : labeled;
    const pick = decodeHtml(
      [...row.matchAll(/sm:table-cell">([^<]+)<\/td>/g)].map((m) => m[1]).find((value) => /win|draw|1x|x2|over|under|btts|gg/i.test(value))
      || row.match(/sm:hidden">([^<]+)<\/span>/)?.[1]
      || textOf(row).match(/\b(Home win|Away win|Draw|Home or Draw|Away or Draw|1X|X2)\b/i)?.[1]
      || '',
    );
    const prob = pctNum(row.match(/Model confidence (\d+) percent/)?.[1] || row.match(/width:([\d.]+)%/)?.[1]);
    if (!teams || !pick) continue;
    add(fixtures, teams.home, teams.away, null, marketsFromTip(pick, teams.home, teams.away, prob || 0.58));
  }
  if (fixtures.length) return fixtures;
  const text = textOf(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+v(?:s)?\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,80}?(Home win|Away win|Draw|[HAX12]|1X|X2)[\s\S]{0,40}?(\d+)\s*%/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1].replace(/^\d{1,2}:\d{2}\s+/, ''), match[2], null, marketsFromTip(match[3], match[1], match[2], match[4]));
  }
  return fixtures;
}

export function parseApwin(html) {
  const fixtures = [];
  for (const card of String(html).split(/<article class="panel p-4"/i).slice(1)) {
    const text = textOf(card);
    const vs = text.match(/([A-Za-z0-9 .'-]{3,40})\s+(?:\d+\s+-\s+\d+\s+)?(?:FT\s+)?(?:v\.?s\.?\s+)?([A-Za-z0-9 .'-]{3,40})\s+Prediction:/i)
      || text.match(/([A-Za-z0-9 .'-]{3,40})\s+v\.s\s+([A-Za-z0-9 .'-]{3,40})/i);
    const tip = text.match(/Prediction:\s*(.+?)(?:Prediction Analysis|Confidence)/i)?.[1];
    const prob = pctNum(text.match(/Confidence\s*([\d.]+)\s*%/)?.[1]);
    if (vs) add(fixtures, vs[1].replace(/^.*?(?:Trophy|League One|Ligue 1)\s+/i, ''), vs[2], null, marketsFromTip(tip, vs[1], vs[2], prob || 0.58));
  }
  return fixtures;
}

export function parseStatBible(html) {
  const fixtures = [];
  const blocksHtml = [html.match(/weekly-tips__top[\s\S]*?<\/section>/)?.[0] || '', ...String(html).split(/class="picks__item"/i).slice(1)];
  for (const block of blocksHtml) {
    const text = textOf(block);
    const match = text.match(/([A-Za-z0-9 .'-]+?)\s+to beat\s+([A-Za-z0-9 .'-]+)/i);
    const homeAway = /·\s*Home/i.test(text);
    const prob = pctNum(text.match(/(\d+)%/)?.[1]);
    if (!match) continue;
    const home = homeAway ? match[1] : match[2];
    const away = homeAway ? match[2] : match[1];
    add(fixtures, match[1].replace(/^.*?(?:week|rating)\s+/i, ''), match[2].replace(/\s+(?:Tunisia|Malaysia|England).*$/i, ''), null, marketsFromTip(`${match[1]} to win`, home, away, prob || 0.58));
  }
  return fixtures;
}

export function parseBetClanList(html) {
  return uniqueLinks(html, /href=['"](https?:\/\/www\.betclan\.com\/predictionsdetails\/football\/[^'"]+)['"]/gi, 'https://www.betclan.com');
}

export function parseBetClanDetail(html, url) {
  const title = decodeHtml(html.match(/<title>([^<]+)/)?.[1] || '');
  const teams = splitTeams(title.split('Prediction')[0]) || splitTeams(url.split('/').pop().replace(/-/g, ' '));
  const text = textOf(html);
  const pcts = [...text.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
  const markets = {};
  if (pcts.length >= 3) {
    const one = oneXtwo(pcts[0], pcts[1], pcts[2]);
    if (one) markets['1x2'] = one;
  }
  if (/over 2\.5/i.test(text)) markets.ou25 = { pick: 'over', probability: 0.58 };
  if (/under 2\.5/i.test(text)) markets.ou25 = { pick: 'under', probability: 0.58 };
  if (/btts[:\s-]*yes|both teams to score[:\s-]*yes/i.test(text)) markets.btts = { pick: 'yes', probability: 0.58 };
  if (/btts[:\s-]*no|both teams to score[:\s-]*no/i.test(text)) markets.btts = { pick: 'no', probability: 0.58 };
  return teams ? fixture(teams.home, teams.away, null, markets) : null;
}

export function parseMightyTipsList(html) {
  return uniqueLinks(html, /href="(https?:\/\/www\.mightytips\.com\/football-predictions\/[^"]+-vs-[^"]+-prediction-[^"]+)"/gi, 'https://www.mightytips.com');
}

export function parseMightyTipsDetail(html, url) {
  const slug = url.split('/').filter(Boolean).pop() || '';
  const teams = splitTeams(slug.replace(/-prediction-\d{2}-\d{2}-\d{4}\/?$/, '').replace(/-/g, ' '));
  const text = textOf(html);
  const tip = text.match(/Main prediction\s+.+?\s+-\s+.+?\s+(.+?)(?:\s{2}|$)/i)?.[1] || text.match(/Main prediction[\s\S]{0,80}/i)?.[0];
  return teams ? fixture(teams.home, teams.away, null, marketsFromTip(tip, teams.home, teams.away)) : null;
}

export function parseFreeSuperTipsList(html) {
  return uniqueLinks(html, /href="(\/predictions\/[^"]+-vs-[^"]+predictions-betting-tips-match-previews[^"]*)"/gi, 'https://www.freesupertips.com');
}

export function parseFreeSuperTipsDetail(html, url) {
  const slug = url.split('/').filter(Boolean).pop() || '';
  const teams = splitTeams(slug.replace(/-predictions-betting-tips-match-previews.*$/, '').replace(/-/g, ' '));
  const text = textOf(html);
  const tip = text.match(/([A-Za-z0-9 .'-]+ to Win|Draw|Over [\d.]+(?: goals)?|Under [\d.]+(?: goals)?|BTTS[^.]+)\s+Reasoning/i)?.[1];
  const score = text.match(/(\d+)\s*-\s*(\d+)/);
  const markets = mergeMarkets(marketsFromTip(tip, teams?.home, teams?.away), score ? marketsFromScore(score[1], score[2]) : {});
  return teams ? fixture(teams.home, teams.away, null, markets) : null;
}

export function parseFootyAccumulatorsList(html) {
  return uniqueLinks(html, /href="(\/predictions\/[^"]+-vs-[^"]+preview-prediction-and-betting-tips)"/gi, 'https://footyaccumulators.com');
}

export function parseFootyAccumulatorsDetail(html, url) {
  const slug = url.split('/').filter(Boolean).pop() || '';
  const teams = splitTeams(slug.replace(/-preview-prediction-and-betting-tips$/, '').replace(/-/g, ' '));
  const text = textOf(html);
  const score = text.match(/Prediction[\s\S]{0,200}?(\d+)\s*-\s*(\d+)/i);
  return teams && score ? fixture(teams.home, teams.away, null, marketsFromScore(score[1], score[2])) : null;
}

export function parseFootballWhispersList(html) {
  return uniqueLinks(html, /href="(https?:\/\/footballwhispers\.com\/blog\/[^"]+-vs?-[^"]+-prediction-[^"]+)"/gi, 'https://footballwhispers.com');
}

export function parseFootballWhispersDetail(html, url) {
  const slug = (url.split('/').filter(Boolean).pop() || '').replace(/-prediction-\d{2}-\d{2}-\d{4}\/?$/, '');
  const teams = splitTeams(slug.replace(/-/g, ' '));
  const text = textOf(html);
  const score = text.match(/Score prediction:\s*.+?\s+(\d+)\s*-\s*(\d+)/i);
  const tip = text.match(/Top tip:\s*([^.]{3,40})/i)?.[1];
  const markets = mergeMarkets(score ? marketsFromScore(score[1], score[2]) : {}, marketsFromTip(tip, teams?.home, teams?.away));
  return teams ? fixture(teams.home, teams.away, null, markets) : null;
}

export function parseEaglePredict(html) {
  const fixtures = [];
  for (const card of String(html).split(/class="card bg-base-300/i).slice(1)) {
    if (/Postponed/i.test(card.slice(0, 4000))) continue;
    const href = card.match(/\/predictions\/match\/([a-z0-9-]+)-vs-([a-z0-9-]+)-prediction/i);
    const names = [...card.matchAll(/<(?:p|div)[^>]*>([^<]{2,50})<\/(?:p|div)>/g)]
      .map((m) => decodeHtml(m[1]))
      .filter((name) => name && !/^(v\.?s\.?|vs|postponed|\d{1,2}:\d{2})$/i.test(name) && !/logo/i.test(name));
    const unique = [...new Set(names)];
    const text = textOf(card).replace(/\bV\.S\b/gi, 'vs');
    const teams = href
      ? { home: href[1].replace(/-/g, ' '), away: href[2].replace(/-/g, ' ') }
      : unique.length >= 2
        ? { home: unique[0], away: unique[1] }
        : splitTeams(text);
    const tip = text.match(/([A-Za-z0-9 .'-]+ Win|Over[^.]{0,24}|Under[^.]{0,24}|BTTS[^.]{0,20}|1X|X2|Draw)/i)?.[1]
      || text.match(/(?:Win|Over|Under|BTTS)[^.]{0,30}/i)?.[0];
    if (teams) add(fixtures, teams.home, teams.away, null, marketsFromTip(tip || text, teams.home, teams.away));
  }
  if (fixtures.length) return fixtures;
  for (const match of String(html).matchAll(/"homeTeam":\{"@type":"SportsTeam","name":"([^"]+)"\},"awayTeam":\{"@type":"SportsTeam","name":"([^"]+)"\}/g)) {
    add(fixtures, decodeHtml(match[1]), decodeHtml(match[2]), null, marketsFromTip('1', match[1], match[2]));
  }
  return fixtures;
}

export function parseSoloPredict(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /([A-Za-z0-9 .'-]{3,40}).{0,40}?([A-Za-z0-9 .'-]{3,40}).{0,40}?TIP\s+(\S+)\s+Odds\s+([\d.]+)/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1], match[2], null, marketsFromTip(match[3], match[1], match[2]));
  }
  return fixtures;
}

export function parsePassionPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="match-row/i).slice(1)) {
    const title = decodeHtml(row.match(/title="View match details for ([^"]+)"/)?.[1] || '');
    const teams = splitTeams(title) || splitTeams(textOf(row));
    const text = textOf(row);
    const pick = text.match(/(?:^|\s)(gg|ng|1x|x2|12|over\s*[\d.]+|under\s*[\d.]+|home\s*\(?1\)|away\s*\(?2\)|dnb\s*\(?[12]\)|draw)(?=\s|$)/i)?.[1]
      || text.match(/- -\s+([A-Za-z0-9()+.\/ ]{1,16})\s+[\d.]+/)?.[1]
      || text.match(/\s(- -|1|X|2)\s+[\d.]+\b/)?.[1];
    const time = text.match(/\b(\d{1,2}:\d{2})\b/)?.[1];
    if (!teams || !pick || pick === '- -') continue;
    add(fixtures, teams.home, teams.away, time ? null : null, marketsFromTip(pick, teams.home, teams.away));
  }
  return fixtures;
}

export function parsePundict(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="mrow"/i).slice(1)) {
    const home = decodeHtml(row.match(/mteam h[\s\S]*?class="nm">([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/mteam a[\s\S]*?class="nm">([^<]+)/)?.[1]);
    const hp = pctNum(row.match(/mteam h[\s\S]*?class="pc">([^<]+)/)?.[1]);
    const ap = pctNum(row.match(/mteam a[\s\S]*?class="pc">([^<]+)/)?.[1]);
    const draw = pctNum(row.match(/Draw\s+(\d+)%/)?.[1]);
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1];
    const one = oneXtwo(hp, draw, ap);
    add(fixtures, home, away, kickoff, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseBeyondElo(html) {
  const fixtures = [];
  for (const slide of String(html).split(/class="bm__slide"/i).slice(1)) {
    const clubs = [...slide.matchAll(/bm__club">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const pcts = [...textOf(slide).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (clubs.length >= 2) add(fixtures, clubs[0], clubs[1], null, one ? { '1x2': one } : {});
  }
  return fixtures;
}

export function parseKickoffScore(html) {
  const fixtures = [];
  for (const card of String(html).split(/<article[^>]*flex h-full/i).slice(1)) {
    const names = [...card.matchAll(/truncate text-sm[^>]*>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const picks = [...card.matchAll(/Probability:[^"]*"[\s\S]*?(\d+)\s*%\s*([^<]+)/g)];
    const text = textOf(card);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(text);
    if (!teams) continue;
    const markets = {};
    for (const pick of picks) Object.assign(markets, marketsFromTip(pick[2], teams.home, teams.away, pick[1]));
    if (!Object.keys(markets).length) {
      const tip = text.match(/(\d+)\s*%\s*([^0-9]{3,40})/);
      if (tip) Object.assign(markets, marketsFromTip(tip[2], teams.home, teams.away, tip[1]));
    }
    add(fixtures, teams.home, teams.away, null, markets);
  }
  return fixtures;
}

export function parseScoreBet24(html) {
  const fixtures = [];
  const cards = [
    ...String(html).split(/class="match"/i).slice(1),
    ...String(html).split(/class="mrow"/i).slice(1),
    ...String(html).split(/class="row"/i).slice(1),
  ];
  for (const card of cards) {
    const teamsHtml = card.match(/class="teams">([\s\S]*?)<\/div>/)?.[1] || '';
    const teams = splitTeams(textOf(teamsHtml).replace(/\s+H2H.*$/, '')) || splitTeams(textOf(card.slice(0, 800)).replace(/\s+H2H.*$/, ''));
    const tip = decodeHtml(card.match(/class="name">([^<]+)/)?.[1] || '')
      || textOf(card).match(/(Over 2\.5 goals|Under 2\.5 goals|BTTS yes|BTTS no|to win \([12X]\))/i)?.[1]
      || '';
    const prob = pctNum(card.match(/class="rate">(\d+)%/)?.[1] || card.match(/Our model[\s\S]{0,80}?(\d+)%/)?.[1] || textOf(card).match(/(\d+)% model/)?.[1]);
    const model = textOf(card).match(/model 1X2:\s*(\d+)%\s*\/\s*(\d+)%\s*\/\s*(\d+)%/);
    const markets = {};
    if (model) {
      const one = oneXtwo(model[1], model[2], model[3]);
      if (one) markets['1x2'] = one;
    }
    if (/btts/i.test(textOf(card)) && /yes|both teams/i.test(tip + textOf(card).slice(0, 200))) {
      markets.btts = { pick: 'yes', probability: (prob || 58) / 100 };
    }
    if (teams) {
      Object.assign(markets, marketsFromTip(tip, teams.home, teams.away, prob || 0.58));
      add(fixtures, teams.home, teams.away, null, markets);
    }
  }
  return fixtures;
}

export { absUrl, parseIso, stripTags, inner, allInner };
