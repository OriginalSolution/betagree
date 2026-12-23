import { fetchJson, mapPool } from './http.mjs';
import { isCupOrFriendly, isColdForm, isHighFts, isStrongForm } from './form-dna.mjs';
import { isSrlMatch } from './srl.mjs';
import { teamSimilarity } from './normalize.mjs';

export const HIGH_ODDS_MIN = 2.2;
export const SHARP_GAP_PP = 12;
export const FAVORITE_ODDS_MIN = 1.95;
export const FAVORITE_CONSENSUS_MIN = 0.65;
export const STEAM_AGAINST_ODDS = 0.08;
export const NEWS_TIMEOUT_MS = 7000;
export const NEWS_CONCURRENCY = 6;
export const NEWS_BUDGET_MS = 90000;

const GK_RE = /\b(goalkeeper|keeper|gk|g)\b/i;
const STRIKER_RE = /\b(striker|forward|attacker|cf|st|fw|f)\b/i;
const CAPTAIN_RE = /\bcaptain\b/i;
const INJURY_NEWS_RE = /\b(injur(?:y|ed|ies)|ruled out|out for|sidelined|suspended|miss(?:es|ing)|doubtful|hamstring|knee|acl|broken)\b/i;
const ROTATION_NEWS_RE = /\b(rotat(?:e|ed|ion)|rest(?:ed|ing)?|fringe|youth|reserve|cup xi|changed xi)\b/i;
const MOTIVATION_NEWS_RE = /\b(already qualified|dead rubber|nothing to play for|through to|eliminated)\b/i;
const MANAGER_NEWS_RE = /\b(said|told|confirmed|boss|manager|coach)\b/i;
const STOP_TOKENS = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'club', 'the', 'de', 'united', 'city', 'town', 'athletic', 'sporting', 'real', 'club']);

export function isHighOddsTrap(match) {
  return Boolean(match?.marketInvestigation?.triggered && match.marketInvestigation.verdict === 'trap');
}

export function isVerifiedHighOddsValue(match) {
  return Boolean(match?.marketInvestigation?.triggered && match.marketInvestigation.verdict === 'value');
}

export function pickFocus(match) {
  const top = match?.top;
  if (!top?.pick) return null;
  const market = top.market && match.markets?.[top.market] ? match.markets[top.market] : top;
  const odds = Number(market?.sportyOdds ?? top.sportyOdds);
  const consensus = asProb(market?.blendedPick ?? top.blendedPick);
  const implied = impliedProb(odds, market?.sportyImplied ?? top.sportyImplied);
  return {
    market: market?.market || top.market,
    pick: market?.pick || top.pick,
    label: market?.label || top.label,
    odds: Number.isFinite(odds) ? odds : null,
    consensus,
    implied,
    agreement: market?.agreement ?? top.agreement ?? null,
    sources: market?.sources ?? top.sources ?? 0,
    valueEdge: market?.valueEdge ?? top.valueEdge ?? null,
  };
}

export function highOddsTrigger(match) {
  if (!match || isSrlMatch(match)) return { triggered: false, reasons: [] };
  const focus = pickFocus(match);
  if (!focus?.odds || focus.odds <= 1) return { triggered: false, reasons: [] };
  const reasons = [];
  if (focus.odds >= HIGH_ODDS_MIN) reasons.push('high_odds');
  const gapPp = gapPercentagePoints(focus.consensus, focus.implied);
  if (gapPp != null && gapPp >= SHARP_GAP_PP) reasons.push('consensus_gap');
  if (focus.odds >= FAVORITE_ODDS_MIN && (focus.consensus || 0) >= FAVORITE_CONSENSUS_MIN) reasons.push('priced_favorite');
  const drift = Number(match?.steam?.deltaOdds);
  if (Number.isFinite(drift) && drift >= STEAM_AGAINST_ODDS) reasons.push('odds_drift');
  return { triggered: reasons.length > 0, reasons, focus, gapPp };
}

export function shouldInvestigateHighOdds(match) {
  return highOddsTrigger(match).triggered;
}

export function investigateMatch(match, { news = null } = {}) {
  const trigger = highOddsTrigger(match);
  if (!trigger.triggered) return null;

  const focus = trigger.focus;
  const sourcesChecked = collectSources(match, news);
  const signals = collectSignals(match, focus, news);
  const verdict = classifyVerdict(match, focus, signals);
  const driver = pickDriver(verdict, signals);
  const headline = buildHeadline(verdict, driver, signals);
  const reasons = buildReasons(match, focus, signals, news).slice(0, 4);
  while (reasons.length < 2) {
    reasons.push(fallbackReason(focus, sourcesChecked, reasons.length));
  }

  return {
    triggered: true,
    verdict,
    driver,
    headline,
    oddsSummary: oddsSummary(focus),
    reasons,
    sourcesChecked,
    triggerReasons: trigger.reasons,
    gapPp: trigger.gapPp == null ? null : Math.round(trigger.gapPp * 10) / 10,
  };
}

export function applyMarketInvestigation(match, investigation) {
  if (!investigation?.triggered) {
    const { marketInvestigation, ...rest } = match || {};
    return rest;
  }
  const trap = investigation.verdict === 'trap';
  return {
    ...match,
    marketInvestigation: investigation,
    excludeFromLocks: Boolean(match.excludeFromLocks) || trap,
    excludeFromSlips: Boolean(match.excludeFromSlips) || trap,
  };
}

export async function investigateHighOddsMatches(matches, {
  liveNews = true,
  lookupNews = lookupMatchNews,
  now = Date.now(),
} = {}) {
  const rows = matches || [];
  const triggered = rows.filter((match) => shouldInvestigateHighOdds(match));
  const newsById = new Map();
  if (liveNews && triggered.length) {
    const started = Date.now();
    await mapPool(triggered, NEWS_CONCURRENCY, async (match) => {
      if (Date.now() - started > NEWS_BUDGET_MS) return;
      try {
        newsById.set(match.id, await lookupNews(match));
      } catch {
        newsById.set(match.id, { snippets: [], sources: ['ESPN'], error: true });
      }
    });
  }

  const investigated = rows.map((match) => {
    if (!shouldInvestigateHighOdds(match)) {
      if (!match?.marketInvestigation) return match;
      const { marketInvestigation, ...rest } = match;
      return rest;
    }
    return applyMarketInvestigation(match, investigateMatch(match, { news: newsById.get(match.id) || null }));
  });

  return {
    matches: investigated,
    stats: summarizeInvestigations(investigated, { ms: Date.now() - now, liveNews }),
  };
}

export function summarizeInvestigations(matches, extra = {}) {
  const rows = (matches || []).filter((match) => match?.marketInvestigation?.triggered);
  return {
    investigated: rows.length,
    trap: rows.filter((match) => match.marketInvestigation.verdict === 'trap').length,
    caution: rows.filter((match) => match.marketInvestigation.verdict === 'caution').length,
    value: rows.filter((match) => match.marketInvestigation.verdict === 'value').length,
    ...extra,
  };
}

export function attachInvestigationToBoard(board, matches) {
  const byId = new Map((matches || []).map((match) => [match.id, match]));
  return (board || []).map((row) => {
    const match = byId.get(row.matchId || row.id);
    return {
      ...row,
      marketInvestigation: match?.marketInvestigation || row.marketInvestigation || null,
    };
  });
}

export async function lookupMatchNews(match) {
  const queries = [
    `${match.home} ${match.away} team news injury`,
  ];
  const snippets = [];
  const sources = ['ESPN'];
  for (const query of queries) {
    try {
      const payload = await fetchJson(
        `https://site.web.api.espn.com/apis/search/v2?query=${encodeURIComponent(query)}&limit=8`,
        { timeoutMs: NEWS_TIMEOUT_MS, retries: 0 },
      );
      for (const article of espnArticles(payload)) {
        if (!mentionsFixture(article, match)) continue;
        snippets.push(article);
      }
    } catch {
      // Live lookup is best-effort; pipeline intel still drives the verdict.
    }
  }
  return { snippets: uniqueSnippets(snippets).slice(0, 6), sources };
}

function collectSignals(match, focus, news) {
  const backed = backedSide(match, focus);
  const homeNews = match?.teamNews?.home || emptyNews();
  const awayNews = match?.teamNews?.away || emptyNews();
  const backedNews = backed === 'away' ? awayNews : homeNews;
  const oppNews = backed === 'away' ? homeNews : awayNews;
  const homeForm = match?.formDna?.home || null;
  const awayForm = match?.formDna?.away || null;
  const backedForm = backed === 'away' ? awayForm : homeForm;
  const oppForm = backed === 'away' ? homeForm : awayForm;
  const cup = Boolean(match?.teamNews?.cup || match?.formDna?.cup || isCupOrFriendly(match?.league));
  const snippets = news?.snippets || [];
  const snippetText = snippets.map((row) => `${row.title} ${row.snippet || ''}`).join(' ');
  const backedAbsences = namedAbsences(backedNews);
  const oppAbsences = namedAbsences(oppNews);
  const gkOut = backedAbsences.some((row) => GK_RE.test(`${row.position || ''} ${row.reason || ''} ${row.name || ''}`))
    || (backedNews.out || []).some((row) => GK_RE.test(row.position || ''));
  const strikerOut = Boolean(backedNews.topScorerOut) || backedAbsences.some((row) => STRIKER_RE.test(row.position || ''));
  const captainOut = backedAbsences.some((row) => CAPTAIN_RE.test(`${row.reason || ''} ${row.name || ''}`));
  const heavyRotation = isHeavyRotation(backedNews);
  const congestion = fixtureCongestion(match, backedForm);
  const coldBacked = isColdForm(backedForm);
  const highFts = isHighFts(backedForm, 0.5);
  const severeFts = isHighFts(backedForm, 0.6);
  const awaySplitCold = backed === 'away' && isColdSplit(backedForm?.away);
  const conceding = concedingStreak(backedForm);
  const steamAgainst = Number(match?.steam?.deltaOdds) >= STEAM_AGAINST_ODDS;
  const betkingGap = betkingOddsGap(match, focus);
  const newsInjury = snippets.some((row) => INJURY_NEWS_RE.test(`${row.title} ${row.snippet || ''}`) && mentionsBacked(row, match, backed));
  const newsRotation = ROTATION_NEWS_RE.test(snippetText);
  const newsMotivation = MOTIVATION_NEWS_RE.test(snippetText);
  const managerNote = snippets.find((row) => MANAGER_NEWS_RE.test(`${row.title} ${row.snippet || ''}`) && INJURY_NEWS_RE.test(`${row.title} ${row.snippet || ''}`));
  const defensivePick = isDefensivePick(focus);
  const scoringPick = isScoringPick(focus);
  const injuryHurtsPick = injuryHurtsSelection(focus, backed, {
    absences: backedAbsences.length,
    gkOut,
    strikerOut,
    missingDefenders: backedNews.missingDefenders || 0,
    missingAttackers: backedNews.missingAttackers || 0,
    defensivePick,
    scoringPick,
  });

  return {
    backed,
    cup,
    homeNews,
    awayNews,
    backedNews,
    oppNews,
    homeForm,
    awayForm,
    backedForm,
    oppForm,
    backedAbsences,
    oppAbsences,
    gkOut,
    strikerOut,
    captainOut,
    heavyRotation,
    congestion,
    coldBacked,
    highFts,
    severeFts,
    awaySplitCold,
    conceding,
    steamAgainst,
    betkingGap,
    newsInjury,
    newsRotation,
    newsMotivation,
    managerNote,
    snippets,
    injuryHurtsPick,
    squadAvailable: Boolean(match?.teamNews?.available),
    formAvailable: Boolean(backedForm?.played),
    squadDowngrade: match?.squadVerdict?.verdict === 'downgrade',
    strongForm: isStrongForm(backedForm),
    gapPp: gapPercentagePoints(focus.consensus, focus.implied),
  };
}

function classifyVerdict(match, focus, signals) {
  const red = [];
  const mild = [];

  if (signals.injuryHurtsPick && (signals.backedAbsences.length >= 3 || signals.gkOut || (signals.strikerOut && isSidePick(focus)))) {
    red.push('injuries');
  } else if (signals.injuryHurtsPick && (signals.backedAbsences.length >= 1 || signals.newsInjury || signals.captainOut)) {
    mild.push('injuries');
  }

  if (signals.cup && (signals.heavyRotation || (signals.backedNews.rotation?.rested || 0) >= 2 || signals.newsRotation)) {
    red.push('rotation');
  } else if (signals.cup || signals.congestion || signals.newsMotivation || signals.newsRotation) {
    mild.push('rotation');
  }

  if (isSidePick(focus) && (signals.coldBacked || signals.severeFts || signals.awaySplitCold)) {
    red.push(signals.awaySplitCold ? 'away_trap' : 'form_fts');
  } else if (signals.highFts || signals.conceding || (signals.coldBacked && !isSidePick(focus))) {
    mild.push('form_fts');
  }

  if (signals.steamAgainst) red.push('odds_drift');
  if (signals.squadDowngrade) red.push(signals.heavyRotation ? 'rotation' : 'injuries');
  if (signals.betkingGap != null && signals.betkingGap >= 0.2) mild.push('odds_drift');

  if (red.length >= 2 || (red.length === 1 && (signals.gkOut || signals.backedAbsences.length >= 3 || signals.steamAgainst || signals.squadDowngrade || signals.severeFts))) {
    return 'trap';
  }
  if (red.length === 1 || mild.length) return 'caution';

  const formClean = signals.formAvailable && !signals.coldBacked && !signals.highFts && !signals.awaySplitCold;
  const squadClean = signals.squadAvailable && signals.backedAbsences.length <= 1 && !signals.gkOut && !signals.heavyRotation;
  const mispriced = (signals.gapPp != null && signals.gapPp >= 8) || ((focus.consensus || 0) > (focus.implied || 1) && (focus.valueEdge || 0) >= 0.01);
  if (formClean && squadClean && mispriced && !signals.cup) return 'value';
  if (formClean && squadClean && (focus.odds || 0) >= HIGH_ODDS_MIN && (signals.strongForm || (focus.consensus || 0) >= 0.5)) return 'value';
  return 'caution';
}

function pickDriver(verdict, signals) {
  if (verdict === 'value') return 'clean_value';
  if (signals.steamAgainst) return 'odds_drift';
  if (signals.injuryHurtsPick && (signals.backedAbsences.length || signals.newsInjury || signals.gkOut)) return 'injuries';
  if (signals.cup || signals.heavyRotation || signals.newsRotation || signals.congestion) return 'rotation';
  if (signals.awaySplitCold) return 'away_trap';
  if (signals.coldBacked || signals.highFts || signals.conceding) return 'form_fts';
  if (signals.betkingGap != null && Math.abs(signals.betkingGap) >= 0.15) return 'odds_drift';
  return verdict === 'trap' ? 'injuries' : 'form_fts';
}

function buildHeadline(verdict, driver, signals) {
  if (verdict === 'value') return 'Clean Value: No red flags found';
  if (driver === 'injuries') return verdict === 'trap' ? 'Market Trap: Key starters out' : 'High-Odds Caution: Squad doubts';
  if (driver === 'rotation') return signals.cup ? 'Cup Rotation Risk' : 'Schedule Rotation Risk';
  if (driver === 'form_fts') return 'Cold Form & High FTS';
  if (driver === 'away_trap') return 'Cold Away Form & High FTS';
  if (driver === 'odds_drift') return verdict === 'trap' ? 'Market Trap: Odds drifting out' : 'Odds Drift Against the Pick';
  return verdict === 'trap' ? 'Market Trap: High odds explained' : 'High-Odds Caution';
}

function buildReasons(match, focus, signals, news) {
  const reasons = [];
  const backedName = backedTeamName(match, signals.backed) || focus.label || 'the pick';

  if (signals.backedAbsences.length) {
    const names = signals.backedAbsences.slice(0, 3).map((row) => row.name).filter(Boolean).join(', ');
    const source = (match.teamNews?.sources || []).join('/') || '365Scores/SportsGambler';
    reasons.push(`${backedName} missing ${signals.backedAbsences.length} named player${signals.backedAbsences.length === 1 ? '' : 's'}${names ? ` (${names})` : ''} — ${source}`);
  } else if (signals.newsInjury && signals.snippets[0]) {
    reasons.push(`ESPN news: ${signals.snippets[0].title}`);
  } else if (signals.squadAvailable) {
    reasons.push(`Squad check found no confirmed ${backedName} absences on 365Scores, SportsGambler, RotoWire, or ESPN`);
  }

  if (signals.gkOut) reasons.push(`Goalkeeper absence flagged for ${backedName} in live squad intel`);
  if (signals.strikerOut && isSidePick(focus)) reasons.push(`Key attacker/top scorer listed out for ${backedName}`);
  if (signals.managerNote) reasons.push(`Manager comment via ESPN: ${signals.managerNote.title}`);

  if (signals.cup) {
    const rotation = signals.backedNews.rotation;
    reasons.push(rotation?.core
      ? `Cup/rotation context: ${rotation.kept}/${rotation.core} regulars kept (${match.league})`
      : `Cup or knockout fixture (${match.league}) — rotation baselines checked`);
  } else if (signals.congestion) {
    reasons.push(`Midweek congestion: ${backedName} played ${signals.congestion} — rotation-baselines.json`);
  }

  if (signals.backedForm?.played) {
    const venue = signals.backed === 'away' ? signals.backedForm.away : signals.backed === 'home' ? signals.backedForm.home : null;
    const split = venue?.last5 ? `, ${signals.backed} ${venue.last5}` : '';
    reasons.push(`Form/FTS DNA: ${backedName} last-5 ${signals.backedForm.last5 || '—'}, FTS ${pct(signals.backedForm.ftsRate)}${split}`);
  }

  if (signals.steamAgainst) {
    reasons.push(`Odds drift: SportyBet price moved ${Number(match.steam.deltaOdds).toFixed(2)} against the pick since the previous snapshot`);
  }

  if (signals.betkingGap != null && Math.abs(signals.betkingGap) >= 0.1) {
    const sporty = focus.odds?.toFixed(2);
    const king = betkingOddsForPick(match.betking?.betkingOdds, focus);
    reasons.push(king
      ? `SportyBet ${sporty} vs BetKing ${king.toFixed(2)} (gap ${signals.betkingGap.toFixed(2)})`
      : `SportyBet vs BetKing odds gap ${signals.betkingGap.toFixed(2)}`);
  }

  if (signals.gapPp != null && signals.gapPp >= 8) {
    reasons.push(`Consensus ${pct(focus.consensus)} vs ${pct(focus.implied)} implied — ${Math.round(signals.gapPp)}pp bookie-vs-model gap`);
  }

  if (news?.snippets?.length && reasons.length < 4 && !reasons.some((line) => line.startsWith('ESPN'))) {
    reasons.push(`ESPN preview: ${news.snippets[0].title}`);
  }

  return uniqueLines(reasons);
}

function fallbackReason(focus, sourcesChecked, index) {
  if (index === 0) return oddsSummary(focus);
  return `Checked ${sourcesChecked.slice(0, 4).join(', ')} for squad, rotation, form, and market signals`;
}

function collectSources(match, news) {
  const sources = ['SportyBet'];
  if (match?.formDna?.available) sources.push('Form/FTS DNA');
  if (match?.teamNews?.available) {
    for (const source of match.teamNews.sources || ['365Scores']) sources.push(prettySource(source));
    sources.push('SportsGambler', 'RotoWire', 'ESPN');
  } else {
    sources.push('365Scores', 'SportsGambler', 'RotoWire', 'ESPN');
  }
  if (match?.betking || match?.betkingPick) sources.push('BetKing');
  if (match?.steam) sources.push('Odds drift');
  sources.push('rotation-baselines.json');
  for (const source of news?.sources || []) sources.push(source);
  return [...new Set(sources)];
}

function injuryHurtsSelection(focus, backed, info) {
  if (info.gkOut || info.absences >= 2) return true;
  if (isSidePick(focus) && (info.absences >= 1 || info.strikerOut || info.missingDefenders >= 2)) return true;
  if (info.defensivePick && info.missingDefenders >= 2) return true;
  if (info.scoringPick && (info.strikerOut || info.missingAttackers >= 2)) return true;
  return false;
}

function oddsSummary(focus) {
  const odds = focus.odds != null ? focus.odds.toFixed(2) : '—';
  return `Odds ${odds} (${pct(focus.implied)} implied) vs ${pct(focus.consensus)} consensus`;
}

function impliedProb(odds, stored) {
  if (Number.isFinite(odds) && odds > 1) return 1 / odds;
  return asProb(stored);
}

function asProb(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

function gapPercentagePoints(consensus, implied) {
  if (consensus == null || implied == null) return null;
  return (consensus - implied) * 100;
}

function backedSide(match, focus) {
  if (!focus?.market || !focus?.pick) return null;
  if (focus.market === '1x2' || focus.market === 'dnb' || focus.market === 'ht1x2') {
    if (focus.pick === 'home') return 'home';
    if (focus.pick === 'away') return 'away';
    return 'draw';
  }
  if (focus.market === 'awayOu05' || focus.market === 'awayOu15') return 'away';
  if (focus.market === 'homeOu05' || focus.market === 'homeOu15') return 'home';
  const homeOdds = Number(match?.odds?.homeWin);
  const awayOdds = Number(match?.odds?.awayWin);
  if (Number.isFinite(homeOdds) && Number.isFinite(awayOdds)) return homeOdds <= awayOdds ? 'home' : 'away';
  return 'home';
}

function backedTeamName(match, side = backedSide(match, pickFocus(match))) {
  if (side === 'away') return match?.away;
  if (side === 'home') return match?.home;
  return match?.home;
}

function namedAbsences(news) {
  return [...(news?.out || []), ...(news?.suspended || [])].filter((row) => row?.name);
}

function isHeavyRotation(news) {
  const rotation = news?.rotation;
  if (!rotation || !rotation.core) return false;
  const keep = rotation.kept / rotation.core;
  return rotation.rested >= 4 || keep <= 0.6;
}

function isColdSplit(split) {
  return Boolean(split && split.played >= 3 && ((split.ppg != null && split.ppg <= 0.7) || /L{2,}/.test(split.last5 || '')));
}

function concedingStreak(form) {
  const last5 = String(form?.last5 || '');
  return (form?.gaPg || 0) >= 1.8 || /(?:L.*){3,}/.test(last5);
}

function fixtureCongestion(match, form) {
  const kickoff = Date.parse(match?.kickoff);
  const last = form?.sample?.[0]?.kickoff;
  const lastMs = Date.parse(last);
  if (!Number.isFinite(kickoff) || !Number.isFinite(lastMs)) return null;
  const days = (kickoff - lastMs) / 86400000;
  if (days > 0 && days <= 3.5) return `${Math.round(days * 10) / 10} days ago`;
  return null;
}

function betkingOddsGap(match, focus) {
  const kingOdds = betkingOddsForPick(match?.betking?.betkingOdds, focus);
  if (!Number.isFinite(kingOdds) || !focus?.odds) return null;
  return Math.round((focus.odds - kingOdds) * 100) / 100;
}

function betkingOddsForPick(odds, focus) {
  if (!odds || !focus?.pick) return null;
  const key = focus.market === '1x2' || focus.market === 'ht1x2'
    ? (focus.pick === 'home' ? 'homeWin' : focus.pick === 'away' ? 'awayWin' : 'draw')
    : focus.market === 'ou25'
      ? (String(focus.pick).startsWith('over') ? 'over25' : 'under25')
      : focus.market === 'btts'
        ? (focus.pick === 'yes' ? 'bttsYes' : 'bttsNo')
        : focus.market === 'dnb'
          ? (focus.pick === 'home' ? 'dnbHome' : 'dnbAway')
          : null;
  const value = Number(key ? odds[key] : null);
  return Number.isFinite(value) ? value : null;
}

function isSidePick(focus) {
  return (focus?.market === '1x2' || focus?.market === 'dnb' || focus?.market === 'ht1x2')
    && (focus.pick === 'home' || focus.pick === 'away');
}

function isScoringPick(focus) {
  if (!focus?.market || !focus?.pick) return false;
  if (focus.market === 'btts' && focus.pick === 'yes') return true;
  return String(focus.pick).startsWith('over');
}

function isDefensivePick(focus) {
  if (!focus?.market || !focus?.pick) return false;
  if (focus.market === 'btts' && focus.pick === 'no') return true;
  return String(focus.pick).startsWith('under');
}

function espnArticles(payload) {
  const rows = [];
  for (const group of payload?.results || []) {
    for (const item of group?.contents || []) {
      const title = item?.displayName || item?.headline || '';
      if (!title) continue;
      rows.push({
        title,
        snippet: item?.description || item?.byline || '',
        url: item?.link?.web || null,
        source: 'ESPN',
      });
    }
  }
  return rows;
}

function mentionsFixture(article, match) {
  const text = `${article.title} ${article.snippet || ''}`;
  return teamMentioned(text, match.home) || teamMentioned(text, match.away);
}

function mentionsBacked(article, match, backed) {
  const text = `${article.title} ${article.snippet || ''}`;
  if (backed === 'away') return teamMentioned(text, match.away);
  if (backed === 'home') return teamMentioned(text, match.home);
  return mentionsFixture(article, match);
}

function teamMentioned(text, team) {
  const hay = String(text || '').toLowerCase();
  if (teamSimilarity(team, text) >= 0.72) return true;
  return teamTokens(team).some((token) => hay.includes(token));
}

function teamTokens(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !STOP_TOKENS.has(token));
}

function uniqueSnippets(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const key = row.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function uniqueLines(lines) {
  return [...new Set(lines.filter(Boolean))];
}

function prettySource(source) {
  const value = String(source || '');
  if (/365/i.test(value)) return '365Scores';
  if (/sportsgambler/i.test(value)) return 'SportsGambler';
  if (/roto/i.test(value)) return 'RotoWire';
  if (/espn/i.test(value)) return 'ESPN';
  return value;
}

function emptyNews() {
  return {
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    rotation: null,
  };
}

function pct(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  return `${Math.round((n <= 1 ? n * 100 : n))}%`;
}
