import { decodeHtml } from './http.mjs';
import { normalizeTeam } from './normalize.mjs';
import { dedupeFixtures } from './picks.mjs';
import {
  marketsFromScore,
  marketsFromTip,
  mergeMarkets,
  oneXtwo,
  pctNum,
  pushFixture,
  splitTeams,
  textOf,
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
  if (!cleanHome || !cleanAway || cleanHome.length > 60 || cleanAway.length > 60) return;
  if (/^(home|away|vs|tip|odds|league|time)$/i.test(cleanHome) || /^(home|away|vs|tip|odds)$/i.test(cleanAway)) return;
  if (!markets || !Object.keys(markets).length) return;
  pushFixture(list, cleanHome, cleanAway, kickoff, markets, extra);
}

function finish(list) {
  return dedupeFixtures(list);
}

function tipMarkets(tip, home, away, probability) {
  const raw = String(tip || '').replace(/\s+/g, ' ').trim();
  if (!raw) return {};
  const mapped = marketsFromTip(raw, home, away, probability || 0.58);
  if (Object.keys(mapped).length) return mapped;
  const score = raw.match(/\b(\d)\s*[-:–]\s*(\d)\b/);
  if (score) return marketsFromScore(score[1], score[2], probability || 0.58);
  return {};
}

function blocks(html, splitter) {
  return String(html || '').split(splitter).slice(1);
}

function namesFrom(html, re) {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
  const global = new RegExp(re.source, flags);
  return [...String(html || '').matchAll(global)].map((m) => decodeHtml(m[1])).filter(Boolean);
}

function todayStamp() {
  const now = new Date();
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return {
    iso: now.toISOString().slice(0, 10),
    dmy: `${dd}.${mm}.${now.getUTCFullYear()}`,
    dmyShort: `${dd}.${mm}.${String(now.getUTCFullYear()).slice(2)}`,
  };
}

export function parseFootballPredictCom(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="mrow"/i)) {
    const teams = namesFrom(row, /class="teams"><span>([^<]+)<\/span><span>([^<]+)/);
    const pair = row.match(/class="teams"><span>([^<]+)<\/span><span>([^<]+)/);
    const pcts = [...row.matchAll(/class="cbox[^"]*">(\d+)%/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/class="tipdot[^"]*">([^<]+)/)?.[1] || '');
    const score = decodeHtml(row.match(/class="(?:pl|cscol)">(\d+\s*-\s*\d+)/)?.[1] || '');
    if (!pair) continue;
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, tipMarkets(tip, pair[1], pair[2]));
    if (score) Object.assign(markets, marketsFromScore(...score.split('-').map((n) => n.trim())));
    add(fixtures, pair[1], pair[2], null, markets);
    void teams;
  }
  return finish(fixtures);
}

export function parseSoccerLoy(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="match-row /i)) {
    const names = namesFrom(row, /text-loy-text">\s*([^<]+)\s*</g);
    const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    if (unique.length < 2) continue;
    const picks = [...row.matchAll(/tip-cell[^"]*is-pick[\s\S]*?tip-label">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const markets = {};
    for (const pick of picks) Object.assign(markets, tipMarkets(pick === '2' ? '2' : pick === '1' ? '1' : pick === 'X' ? 'X' : pick, unique[0], unique[1]));
    add(fixtures, unique[0], unique[1], null, markets);
  }
  return finish(fixtures);
}

export function parseStats24(html) {
  const fixtures = [];
  for (const row of blocks(html, /sts_cont_list_row_tbody/i)) {
    const names = namesFrom(row, /class="team_name">([^<]+)/g);
    const market = decodeHtml(row.match(/sts_cont_list_market[\s\S]*?<a[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/per-(\d+)/)?.[1] || textOf(row).match(/(\d+)\s*%/)?.[1]);
    const score = textOf(row.match(/sts_cont_list_score[\s\S]*?<\/div>/)?.[0] || '');
    if (names.length < 2 || !market || /no results/i.test(textOf(row))) continue;
    const home = names.at(-2);
    const away = names.at(-1);
    if (/\d+\s*:\s*\d+/.test(score) && !/-:-/.test(score)) continue;
    add(fixtures, home, away, null, tipMarkets(market, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseTopFootballPredictions(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="pred-row/i)) {
    const teams = row.match(/pred-teams[\s\S]*?<a[^>]*>\s*([^<]+)\s*<\/a>[\s\S]*?<a[^>]*>\s*([^<]+)\s*<\/a>/)
      || row.match(/data-search="([^"]+)"/);
    let home;
    let away;
    if (teams && teams[2]) {
      home = decodeHtml(teams[1]);
      away = decodeHtml(teams[2]);
    } else {
      const search = decodeHtml(row.match(/data-search="([^"]+)"/)?.[1] || '');
      const parts = search.split(/\s+/);
      if (parts.length >= 2) {
        home = parts[0];
        away = parts[1];
      }
    }
    const titled = [...row.matchAll(/class="pred-team[^"]*"[^>]*title="([^"]+)"/g)].map((m) => decodeHtml(m[1]));
    const names = titled.length >= 2 ? titled : namesFrom(row, /class="pred-team[^"]*"[^>]*>\s*([^<]+)/g);
    if (names.length >= 2) {
      home = names[0];
      away = names[1];
    }
    const tip = decodeHtml(row.match(/pred-tip-badge[^>]*>([^<]+)/)?.[1] || '');
    add(fixtures, home, away, null, tipMarkets(tip, home, away, 0.58));
  }
  return finish(fixtures);
}

export function parseSoccerVise(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="tr"/i)) {
    const names = namesFrom(row, /class="tr-name">([^<]+)/g);
    const tip = decodeHtml(row.match(/Our tip:\s*<b>([^<]+)/)?.[1] || textOf(row).match(/Our tip:\s*([^,]+)/)?.[1] || '');
    const prob = pctNum(textOf(row).match(/Our tip:[^,]+,\s*(\d+)%/)?.[1]);
    const odds = [...row.matchAll(/class="odd[^"]*"><i>([1X2])<\/i>([\d.]+)/g)];
    const markets = {};
    if (odds.length >= 3) {
      const { probsFromOdds } = { probsFromOdds: null };
      void probsFromOdds;
    }
    Object.assign(markets, tipMarkets(tip, names[0], names[1], prob || 0.58));
    if (names.length >= 2) add(fixtures, names[0], names[1], null, markets);
  }
  return finish(fixtures);
}

export function parseFootballPredictionsAi(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="fixture-card/i)) {
    const names = namesFrom(card, /class="team-name">([^<]+)/g);
    const tip = decodeHtml(card.match(/tip-badge[^>]*>([^<]+)/)?.[1] || '');
    const prob = pctNum(card.match(/tip-confidence[\s\S]*?<span>(\d+)%/)?.[1]);
    const date = decodeHtml(card.match(/fixture-date">([^<]+)/)?.[1] || '');
    const time = decodeHtml(card.match(/fixture-time">([^<]+)/)?.[1] || '');
    if (names.length < 2) continue;
    add(fixtures, names[0], names[1], date && time ? null : null, tipMarkets(normalizeAiTip(tip), names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

function normalizeAiTip(tip) {
  return String(tip || '')
    .replace(/И двете отбелязват:\s*Да/i, 'BTTS Yes')
    .replace(/И двете отбелязват:\s*Не/i, 'BTTS No')
    .replace(/Под\s*/i, 'Under ')
    .replace(/Над\s*/i, 'Over ')
    .replace(/Гост(?:\s*[-+].*)?/i, 'Away')
    .replace(/Домакин|Дома/i, 'Home')
    .replace(/\bAway\s*[-+].*$/i, 'Away')
    .replace(/\bHome\s*[-+].*$/i, 'Home');
}

export function parse254SureTip(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="stp-match-card"/i)) {
    const names = namesFrom(card, /<strong>([^<]+)<\/strong>/g);
    const pcts = [...textOf(card).matchAll(/(\d+)%\s+(HOME|DRAW|AWAY)/gi)];
    const map = Object.fromEntries(pcts.map((m) => [m[2].toLowerCase(), Number(m[1])]));
    const tip = textOf(card).match(/TIPS\s+([1X2])/i)?.[1];
    const markets = {};
    const one = oneXtwo(map.home, map.draw, map.away);
    if (one) markets['1x2'] = one;
    Object.assign(markets, tipMarkets(tip, names[0], names[1]));
    if (names.length >= 2) add(fixtures, names[0], names[1], null, markets);
  }
  return finish(fixtures);
}

export function parseKcPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="kc-match-row /i)) {
    const label = decodeHtml(row.match(/href="https?:\/\/kcpredict\.com\/\d+\/([^"]+)"/)?.[1] || '');
    const teams = splitTeams(label.replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const text = textOf(row);
    const tip = text.match(/Tips\s+(.+?)\s+Odds/i)?.[1] || text.match(/\b(AWEH|HWEH|Home Win|Away Win|1X|X2|Over [\d.]+|Under [\d.]+)\b/i)?.[1];
    const prob = pctNum(text.match(/Prob\.\s+(\d+)/i)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseFinalPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="wp-match-row/i)) {
    const home = decodeHtml(row.match(/wp-match-teams__name--home[\s\S]*?<p>([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/wp-match-teams__name--away[\s\S]*?<p>([^<]+)/)?.[1] || row.match(/wp-match-teams__away[\s\S]*?<p>([^<]+)/)?.[1]);
    const tip = decodeHtml(row.match(/wp-tip-box__value">([^<]+)/)?.[1] || textOf(row).match(/TIP\s+(.+?)\s+Prob/i)?.[1] || '');
    const prob = pctNum(row.match(/value--prob">(\d+)%/)?.[1] || textOf(row).match(/Prob\s+(\d+)%/)?.[1]);
    add(fixtures, home, away, null, tipMarkets(tip, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseGreatPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /\/soccer\/prediction\//i)) {
    const slug = row.match(/^([^"]+)/)?.[1] || '';
    const teams = splitTeams(slug.split('/today/')[0].replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const tip = textOf(row).match(/Tip\s+([A-Z0-9xX().+\/ ]{1,20})\s+Odds/i)?.[1];
    if (teams && tip) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseTodaysPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="tp-tc"/i)) {
    const names = namesFrom(row, /class="tp-tc-team">([^<]+)/g);
    const tip = decodeHtml(row.match(/<strong>([^<]+)<\/strong>/)?.[1] || textOf(row).match(/Tip\s+(.+?)\s+Odds/)?.[1] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseTipsFame(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="tf-match-row/i)) {
    const names = namesFrom(row, /truncate max-w-full">([^<]+)/g);
    const text = textOf(row);
    const tip = text.match(/\b(\d{1,2}:\d{2})\s+[A-Za-z0-9 .'-]+\s+(.+?)\s+Odds/)?.[2]
      || text.match(/\b(Over [\d.]+|Under [\d.]+|GG|NG|1X|X2|12|[12X]|Home|Away)\b/)?.[1];
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseVistaPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /\/soccer\/prediction\//i)) {
    const slug = row.match(/^([^"]+)/)?.[1] || '';
    const teams = splitTeams((slug.split('/').slice(-3, -2)[0] || slug).replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const names = namesFrom(row.slice(0, 2200), /font-semibold[^>]*>\s*([^<]+)\s*</g);
    const home = names[0] || teams?.home;
    const away = names[1] || teams?.away;
    const text = textOf(row.slice(0, 2200));
    const tip = text.match(/Tips\s+(.+?)\s+\d+/)?.[1] || text.match(/\b(OVER [\d.]+|UNDER [\d.]+|1X|X2|HOME\(1\)|AWAY\(2\)|[12X])\b/i)?.[1];
    const prob = pctNum(text.match(/(\d{2,3})\s*$/)?.[1]);
    add(fixtures, home, away, null, tipMarkets(tip, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseLensPredict(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="match-row-card/i)) {
    const names = namesFrom(card, /title="([^"]+)"/g).filter((name) => !/predict|logo|icon/i.test(name));
    const tip = decodeHtml(card.match(/>Tips<\/p><p[^>]*>([^<]+)/)?.[1] || textOf(card).match(/Tips\s+(.+?)(?:\s+Tips|\s*$)/)?.[1] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseMasterPredict(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/aria-label="([^"]+ vs [^"]+)"[\s\S]{0,2500}?line-clamp-1">([^<]+)<[\s\S]{0,200}?(\d+)%/g)) {
    const teams = splitTeams(decodeHtml(match[1]));
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(decodeHtml(match[2]), teams.home, teams.away, match[3]));
  }
  if (fixtures.length) return finish(fixtures);
  for (const match of String(html).matchAll(/"name":\s*"([^"]+ vs [^"]+)"[\s\S]{0,200}?"description":\s*"[^"]*prediction:\s*([^"]+)"/g)) {
    const teams = splitTeams(decodeHtml(match[1]));
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(decodeHtml(match[2]).replace(/\.$/, ''), teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseAcePredict(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="tip-card"/i)) {
    const names = namesFrom(card, /<p class="truncate">([^<]+)/g);
    const tip = decodeHtml(card.match(/Tip:<\/small>\s*<strong>([^<]+)/)?.[1] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseCorrectPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="match-row /i)) {
    const label = decodeHtml(row.match(/prediction\/([^"/]+)-vs-([^"/]+)\//)?.slice(1).join(' vs ') || '');
    const teams = splitTeams(label.replace(/-/g, ' '));
    const tip = decodeHtml(row.match(/match-pick__value">([^<]+)/)?.[1] || '');
    const prob = pctNum(textOf(row.match(/Prob[\s\S]{0,200}/)?.[0] || '').match(/([\d.]+)/)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseDirectPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="vp-m-row"/i)) {
    const names = namesFrom(row, /<span>([^<]+)<\/span>/g).filter((name) => !/^\d/.test(name));
    const href = decodeHtml(row.match(/href="[^"]+\/\d+\/([^"]+)"/)?.[1] || '');
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(href.replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const text = textOf(row);
    const tip = text.match(/\b(Away|Home|Draw|AWEH|HWEH|1X|X2|Over [\d.]+)\b/i)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseSureSixPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /ss-tipstore-row /i)) {
    const label = decodeHtml(row.match(/aria-label="View prediction: ([^"]+)"/)?.[1] || '');
    const teams = splitTeams(label);
    const tip = textOf(row).match(/Tips\s+(.+?)(?:\s+Odds|$)/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseTrustPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /\/soccer\/prediction\//i)) {
    const slug = row.match(/^([^"]+)/)?.[1] || '';
    const teams = splitTeams(slug.split('/today/')[0].replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const text = textOf(row);
    const tip = text.match(/TIPS\s+([A-Z0-9xX.+ ]{1,16})/)?.[1];
    const prob = pctNum(text.match(/PROB %\s+(\d+)/)?.[1]);
    if (teams && tip) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseSoccerVictor(html) {
  const fixtures = [];
  const source = String(html);
  const parts = source.split(/Pre-match win probability/i);
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1].slice(-6000);
    const card = parts[i].slice(0, 1800);
    const names = namesFrom(prev, /<p class="text-xs lg:text-sm">\s*([^<]+)\s*<\/p>/g);
    const aria = card.match(/aria-label="([^"]+%)"/)?.[1] || '';
    const ariaTeams = aria.match(/^(.+?)\s+\d+%,\s*draw\s+\d+%,\s*(.+?)\s+\d+%/i);
    const pcts = [...(aria || card).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const pick = textOf(card).match(/1X2 pick\s+([A-Z0-9xX]+)/)?.[1] || '';
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    const home = ariaTeams?.[1] || names.at(-2);
    const away = ariaTeams?.[2] || names.at(-1);
    Object.assign(markets, tipMarkets(pick, home, away));
    add(fixtures, home, away, null, markets);
  }
  return finish(fixtures);
}

export function parseFreePredict(html) {
  const fixtures = [];
  const potd = String(html).match(/vp-pick-body[\s\S]*?Tip:\s*([^<]+)[\s\S]*?class="vp-tip[^"]*">([^<]+)/);
  if (potd) {
    const names = namesFrom(html.match(/vp-pick-body[\s\S]*?<\/a>/)?.[0] || '', /mc-crest[^>]*>\s*([^<]+)/g);
    const pcts = [...(html.match(/mc-split-l[\s\S]*?<\/span>/)?.[0] || '').matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const markets = {};
    const one = pcts.length >= 3 ? oneXtwo(pcts[0], pcts[1], pcts[2]) : null;
    if (one) markets['1x2'] = one;
    if (names.length >= 2) {
      Object.assign(markets, tipMarkets(decodeHtml(potd[2] || potd[1]), names[0], names[1]));
      add(fixtures, names[0], names[1], null, markets);
    }
  }
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    if (/vp-tip won|vp-tip lost/i.test(row)) continue;
    const label = textOf(row.match(/<a [^>]*>[\s\S]*?<\/a>/)?.[0] || '');
    const teams = splitTeams(label.replace(/\sv\s/i, ' vs '));
    const tip = decodeHtml(row.match(/class="vp-tip[^"]*"[^>]*>([^<]+)/)?.[1] || '');
    if (teams && tip) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parse100Predict(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="pp-match group/i)) {
    const names = namesFrom(card, /<span class="block truncate[^"]*">\s*([^<]+)\s*<\/span>/g);
    const linked = namesFrom(card, /<span class="[^"]*font-semibold[^"]*">\s*([^<]+)\s*<\/span>/g);
    const fallback = namesFrom(card, /title="([^"]+)"/g);
    const home = names[0] || linked[0] || fallback[0];
    const away = names[1] || linked[1] || fallback[1];
    const tip = decodeHtml(card.match(/pp-pick-stats__tip">([^<]+)/)?.[1] || '');
    const prob = pctNum(textOf(card).match(/(\d+)\s*%/)?.[1]);
    add(fixtures, home, away, null, tipMarkets(tip, home, away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseEkeTips(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="match-row/i)) {
    const names = namesFrom(row, /class="mr-name">([^<]+)/g);
    const tip = decodeHtml(row.match(/<small>Tip<\/small><b>([^<]+)/)?.[1] || '');
    const prob = pctNum(row.match(/Confidence<\/small><b>(\d+)%/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseBetWinningTips(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="fp-card/i)) {
    const names = namesFrom(card, /class="glass-team[^"]*">\s*([^<]+)/g).map((name) => name.trim()).filter(Boolean);
    const text = textOf(card);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(text.replace(/\s+VS\s+/i, ' vs '));
    const tip = text.match(/Tip\s+(.+?)\s+Odds/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away.replace(/\s+Tip.*$/, ''), null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseEverydayWinningTips(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="fp-prediction-card/i)) {
    const home = decodeHtml(card.match(/data-fpx-home="([^"]+)"/)?.[1]);
    const away = decodeHtml(card.match(/data-fpx-away="([^"]+)"/)?.[1]);
    const tip = decodeHtml(card.match(/data-fpx-pred="([^"]+)"/)?.[1] || '');
    add(fixtures, home, away, null, tipMarkets(tip, home, away));
  }
  return finish(fixtures);
}

export function parseMorePredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/font-lato grow/i).slice(1)) {
    const names = namesFrom(row, /<p>([^<]+)<\/p>/g);
    const tip = textOf(row).match(/\b(AWEH|HWEH|1X|X2|12|Over [\d.]+|Under [\d.]+|Home|Away|Draw)\b/i)?.[1];
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseMustWinPredict(html) {
  const fixtures = [];
  const text = textOf(html);
  const re = /-\s+([A-Za-z0-9 .'-]{2,40})\s+-\s+([A-Za-z0-9 .'-]{2,40})\s+((?:HOME OR DRAW|AWAY OR DRAW|AWEH|HWEH|Over [\d.]+|Under [\d.]+|Home Win|Away Win|1X|X2)[^|]{0,20})\s+\|/gi;
  let match;
  while ((match = re.exec(text))) {
    add(fixtures, match[1], match[2], null, tipMarkets(match[3], match[1], match[2]));
  }
  return finish(fixtures);
}

export function parseHostPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (cells.length < 3) continue;
    const teams = splitTeams(cells[1]);
    const tip = cells[2];
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseSocaPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="match"/i)) {
    const names = namesFrom(row, /class="teamname">([^<]+)/g);
    const tip = decodeHtml(row.match(/class="pick">([^<]+)/)?.[1] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseSureForebet(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="mc\s*"/i)) {
    const names = namesFrom(card, /class="mc__team-name">([^<]+)/g);
    const text = textOf(card);
    const tip = text.match(/(Over 1\.5|Under 1\.5|Over 2\.5)/i)?.[1] || 'Over 1.5';
    const prob = pctNum(card.match(/mc__ring[\s\S]*?<span>(\d+)/)?.[1] || text.match(/(\d+)\s*%/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseEmpirePredictions(html) {
  const fixtures = [];
  for (const card of String(html).split(/\/view\//i).slice(1)) {
    const slug = card.match(/\/([^"']+)"/)?.[1] || '';
    const teams = splitTeams(slug.replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const tip = textOf(card).match(/Expert Tip\s+([A-Za-z0-9xX.+ ]{1,20})/)?.[1] || textOf(card).match(/\b(Home|Away|Draw|[12X]|1X|X2)\b/)?.[1];
    const prob = pctNum(textOf(card).match(/(\d+)\s*%/)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseBetweysure(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="prediction-card(?:\s[^"]*)?"/i)) {
    const names = namesFrom(card, /team-name-label[^>]*>([^<]+)/g);
    const text = textOf(card);
    const teams = names.length >= 2
      ? { home: names[0], away: names[1] }
      : splitTeams(text.replace(/\s+VS\s+/i, ' vs '));
    const tip = decodeHtml(card.match(/pred-tip-selection[^>]*>([^<]+)/)?.[1] || '')
      || text.match(/PREDICTION\s+(.+?)(?:\s{2}|$)/i)?.[1];
    const kickoff = card.match(/datetime="([^"]+)"/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, kickoff, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseOraclePredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /\/predictions\//i)) {
    const slug = row.match(/^([^"]+)/)?.[1] || '';
    const teams = splitTeams(slug.replace(/-\d{4}-\d{2}-\d{2}.*$/, '').replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const text = textOf(row);
    const tip = text.match(/Tip\s+([A-Z0-9xX]{1,6})/)?.[1];
    const prob = pctNum(text.match(/Prob\.\s+(\d+)%/)?.[1]);
    if (teams && tip) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseWinSureOdds(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="wo-match-card /i)) {
    const text = textOf(card);
    const names = namesFrom(card, /truncate[^>]*>\s*([^<]+)/g);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(text);
    const tip = text.match(/Tips\s+(Over 1\.5|Under 1\.5)/i)?.[1] || 'Over 1.5';
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseTipsRow(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="tipsrow"/i)) {
    const cells = namesFrom(row, /class="tipscell[^"]*"[^>]*>([^<]+)/g);
    const text = textOf(row.slice(0, 1200));
    const tip = cells[3] || text.match(/\s((?:Home|Away|Draw)(?:\s*&\s*[A-Za-z0-9. ]+)?|Over [\d.]+|Under [\d.]+)\s+Odd/)?.[1];
    const home = cells[1];
    const away = cells[2];
    if (home && away && tip) add(fixtures, home, away, null, tipMarkets(tip, home, away));
    else {
      const tip2 = text.match(/\s((?:Home|Away|Draw)(?:\s*&\s*[A-Za-z0-9. ]+)?)\s+Odd/)?.[1];
      const body = text.replace(/^\d{1,2}:\d{2}\s+/, '').replace(/\s+(Home|Away|Draw).*$/, '');
      const parts = body.trim().split(/\s+/);
      if (parts.length >= 2 && tip2) {
        const mid = Math.ceil(parts.length / 2);
        add(fixtures, parts.slice(0, mid).join(' '), parts.slice(mid).join(' '), null, tipMarkets(tip2, parts[0], parts.at(-1)));
      }
    }
  }
  return finish(fixtures);
}

export function parseFreeSoccerTipsEu(html) {
  const fixtures = [];
  const stamp = todayStamp();
  const source = String(html);
  const markers = [...source.matchAll(/Date:\s*(\d{2}\.\d{2}\.\d{2,4})/gi)];
  for (let i = 0; i < markers.length; i++) {
    const date = markers[i][1];
    if (date !== stamp.dmyShort && date !== stamp.dmy) continue;
    const section = source.slice(markers[i].index, markers[i + 1]?.index || source.length);
    for (const row of section.split(/<tr[\s>]/i).slice(1)) {
      const home = decodeHtml(row.match(/fst-team1">([^<]+)/)?.[1] || '');
      const away = decodeHtml(row.match(/fst-team2">([^<]+)/)?.[1] || '');
      const pred = textOf(row.match(/fst-col-prediction[\s\S]*?<\/td>/)?.[0] || '');
      const score = pred.match(/(\d+):(\d+)/);
      add(fixtures, home, away, null, mergeMarkets(tipMarkets(pred, home, away), score ? marketsFromScore(score[1], score[2]) : {}));
    }
  }
  return finish(fixtures);
}

export function parseMixedOdds(html) {
  const fixtures = [];
  for (const row of blocks(html, /p-2 lg:px-5 grid lg:grid-cols-3/i)) {
    const names = namesFrom(row, /<p class="[^"]*(?:truncate|line-clamp-1)[^"]*">\s*([^<]+)\s*<\/p>/g);
    const text = textOf(row);
    const tip = text.match(/Tip\s+(.+?)\s+Odds/)?.[1] || text.match(/Tip\s+(Over [\d.]+|Under [\d.]+|Home|Away|Draw|1X|X2)/i)?.[1];
    const prob = pctNum(text.match(/(\d+)%/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseTodayBettingTips(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="tr-match"/i).slice(1)) {
    const home = decodeHtml(row.match(/tr-side home[\s\S]*?tr-team"[^>]*>([^<]+)/)?.[1] || row.match(/title="([^"]+)"/)?.[1]);
    const away = decodeHtml(row.match(/tr-side away[\s\S]*?tr-team"[^>]*>([^<]+)/)?.[1]);
    const wrap = row;
    const tip = decodeHtml(wrap.match(/tr-tip[^>]*>([^<]+)/)?.[1] || textOf(wrap).match(/\b(Over [\d.]+|Under [\d.]+|1X|X2|Home|Away|Draw)\b/)?.[1] || '');
    const prob = pctNum(textOf(wrap).match(/(\d+)%/)?.[1]);
    add(fixtures, home, away, null, tipMarkets(tip, home, away, prob || 0.58));
  }
  for (const row of blocks(html, /class="upcoming-item"/i)) {
    const names = namesFrom(row, /upcoming-team-name"[^>]*>([^<]+)/g);
    const tip = textOf(row).match(/\b(Over [\d.]+|Under [\d.]+|1X|X2|[12X]|Home|Away)\b/)?.[1];
    const prob = pctNum(textOf(row).match(/(\d+)%/)?.[1]);
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1], prob || 0.58));
  }
  return finish(fixtures);
}

export function parseSmartPredicts(html) {
  const fixtures = [];
  const stamp = todayStamp();
  const dmy = `${stamp.dmy.slice(0, 2)}-${stamp.dmy.slice(3, 5)}-${stamp.dmy.slice(6)}`;
  for (const card of blocks(html, /sure-match-card/i)) {
    const text = textOf(card);
    if (text.includes('-') && !text.includes(dmy) && /\d{2}-\d{2}-\d{4}/.test(text) && !text.includes(dmy)) continue;
    const names = namesFrom(card, /truncate[^>]*>\s*([^<]+)\s*</g);
    const tip = decodeHtml(card.match(/Tips<\/p>[\s\S]*?<span[^>]*>([^<]+)/)?.[1] || text.match(/Tips\s+([A-Za-z0-9xX.+ ]{1,16})\s+Odds/)?.[1] || '');
    if (names.length >= 2) add(fixtures, names[0], names[1], null, tipMarkets(tip, names[0], names[1]));
  }
  return finish(fixtures);
}

export function parseChampionsPredict(html) {
  const fixtures = [];
  for (const row of blocks(html, /class="goal-match-row"/i)) {
    const label = decodeHtml(row.match(/aria-label="View match: ([^"]+)"/)?.[1] || '');
    const teams = splitTeams(label);
    const tip = textOf(row).match(/TIPS\s+(.+?)$/)?.[1] || textOf(row).match(/\b(OVER [\d.]+|UNDER [\d.]+|1X|X2)\b/)?.[1];
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseTipsPrediction(html) {
  const fixtures = [];
  for (const card of blocks(html, /class="tps-card"/i)) {
    const text = textOf(card);
    const home = text.match(/HOME\s+(.+?)\s+Kick-off/)?.[1];
    const away = text.match(/AWAY\s+(.+?)\s+Tip/)?.[1];
    const tip = text.match(/Tip\s+(.+?)\s+Odds/)?.[1];
    add(fixtures, home, away, null, tipMarkets(tip, home, away));
  }
  return finish(fixtures);
}

export function parseSurestPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    if (cells.length < 5) continue;
    const teams = splitTeams(cells[2]);
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(cells[3], teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseFlashPredict(html) {
  const fixtures = [];
  for (const row of String(html).split(/football\/prediction\//i).slice(1)) {
    const slug = row.match(/^([^/]+)/)?.[1] || '';
    const teams = splitTeams(slug.replace(/-vs-/i, ' vs ').replace(/-/g, ' '));
    const chunk = textOf(row.slice(0, 2500));
    const tip = chunk.match(/Tips\s+(Over 2\.5|Under 2\.5)/i)?.[1] || 'Over 2.5';
    const prob = pctNum(chunk.match(/Probability\s+([\d.]+)%/)?.[1] || chunk.match(/([\d.]+)%/)?.[1]);
    if (teams) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away, prob || 0.58));
  }
  return finish(fixtures);
}

export function parseAccurateSoccer(html) {
  const fixtures = [];
  for (const card of String(html).split(/<article[\s>]/i).slice(1)) {
    const text = textOf(card);
    if (!/\+2\.5|Over 2\.5|Tips/.test(text)) continue;
    const names = namesFrom(card, /<div class="min-w-0 truncate[^"]*">([^<]+)<\/div>/g);
    const teams = names.length >= 2 ? { home: names[0], away: names[1] } : splitTeams(text.replace(/\s+VS\s+/i, ' vs '));
    const tip = text.match(/Tips\s+(\+?2\.5|Over 2\.5|Under 2\.5)/i)?.[1] || '+2.5';
    if (teams) add(fixtures, teams.home, teams.away.replace(/\s+Tips.*$/, ''), null, tipMarkets(/under/i.test(tip) ? 'Under 2.5' : 'Over 2.5', teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseFreeFootballPredictionsNet(html) {
  const fixtures = [];
  const stamp = todayStamp();
  const sections = String(html).split(/Date\s+/i);
  for (const section of sections) {
    if (!section.startsWith(stamp.dmy) && !section.startsWith(stamp.iso)) continue;
    for (const row of section.split(/<tr[\s>]/i).slice(1)) {
      const text = textOf(row);
      const teams = splitTeams(text.replace(/\s+-\s+/, ' vs '));
      const tip = text.match(/(Over [\d.]+(?: goals)?|Under [\d.]+(?: goals)?|Both Teams To Score|[12X]|1X|X2)/i)?.[1];
      const score = text.match(/(\d+):(\d+)/);
      if (!teams) continue;
      add(fixtures, teams.home, teams.away, null, mergeMarkets(tipMarkets(tip || '', teams.home, teams.away), score ? marketsFromScore(score[1], score[2]) : {}));
    }
  }
  return finish(fixtures);
}

export function parseArchiveTips(html) {
  const fixtures = [];
  const stamp = todayStamp();
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textOf(m[1]));
    const date = cells.find((cell) => /^\d{2}\.\d{2}\.\d{4}$/.test(cell));
    if (date && date !== stamp.dmy) continue;
    const game = cells.find((cell) => /\s-\s/.test(cell));
    const pickCell = cells.find((cell) => /\d+\.\d+\s*odd/i.test(cell));
    const teams = splitTeams((game || '').replace(/\s+-\s+/, ' vs '));
    const tip = (pickCell || '').replace(/\s+[\d.]+\s*odd.*$/i, '').trim();
    if (/^1x$/i.test(tip)) {
      add(fixtures, teams?.home, teams?.away, null, { dc: { pick: 'dc1x', probability: 0.58 } });
      continue;
    }
    if (teams && tip) add(fixtures, teams.home, teams.away, null, tipMarkets(tip, teams.home, teams.away));
  }
  return finish(fixtures);
}

export function parseWinningTipsOrg(html) {
  return parseArchiveTips(html);
}

export { normalizeTeam };
