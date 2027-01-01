import { MARKETS, bookingSelection } from './markets.mjs';
import { matchFixture } from './match.mjs';
import {
  formDnaLabel,
  isColdForm,
  isHighFts,
  isLowFts,
  isStrongForm,
} from './form-dna.mjs';
import { evaluateSquadVerdict, HIGH_FTS, SEVERE_FTS } from './squad-verdict.mjs';

export const ACCRA_TZ = 'Africa/Accra';
export const LONG_WEEK_DAYS = 14;
export const STREAK_FEED_IDS = ['streaks-today', 'streaks-long-week', 'streaks'];

export function accraDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-CA', { timeZone: ACCRA_TZ });
}

export function accraDateLabel(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short', timeZone: ACCRA_TZ });
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', timeZone: ACCRA_TZ });
  const month = date.toLocaleDateString('en-GB', { month: 'short', timeZone: ACCRA_TZ });
  const time = date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: ACCRA_TZ,
  });
  return `${weekday} ${day} ${month} · ${time} GMT`;
}

export function streakDateMeta(kickoff, now = new Date()) {
  const kickoffIso = kickoff && !Number.isNaN(Date.parse(kickoff)) ? new Date(kickoff).toISOString() : null;
  const dateKey = kickoffIso ? accraDateKey(kickoffIso) : null;
  const todayKey = accraDateKey(now);
  const dateBucket = bucketForDate(dateKey, todayKey);
  return {
    dateKey,
    kickoffIso,
    dateLabel: kickoffIso ? accraDateLabel(kickoffIso) : '',
    dateBucket,
    today: dateBucket === 'today',
    longWeek: dateBucket === 'today' || dateBucket === 'longWeek',
  };
}

export function bucketForDate(dateKey, todayKey) {
  if (!dateKey || !todayKey) return 'later';
  if (dateKey === todayKey) return 'today';
  const diff = dayDiff(todayKey, dateKey);
  if (diff >= 1 && diff < LONG_WEEK_DAYS) return 'longWeek';
  if (diff < 0) return 'past';
  return 'later';
}

export function streakFocus(match) {
  const pick = match?.streakPick;
  if (pick?.market && pick?.pick) {
    const market = match.markets?.[pick.market] || {};
    const odds = streakOdds(match, pick.market, pick.pick, market);
    return {
      ...market,
      market: pick.market,
      pick: pick.pick,
      label: pick.label || market.label || pick.pick,
      sportyOdds: odds,
      sources: market.sources || 1,
      agreement: market.agreement ?? 0.7,
      booking: market.booking || bookingSelection(match, pick.market, pick.pick),
    };
  }
  return match?.top || null;
}

export function attachCachedTeamDna(match, cache) {
  if (!match || !cache?.teams) return match;
  const homeCache = lookupCacheTeam(cache, match.home);
  const awayCache = lookupCacheTeam(cache, match.away);
  const homeForm = match.formDna?.home?.played ? match.formDna.home : homeCache?.form;
  const awayForm = match.formDna?.away?.played ? match.formDna.away : awayCache?.form;
  const next = { ...match };
  if (homeForm?.played || awayForm?.played) {
    next.formDna = {
      available: true,
      cup: Boolean(match.formDna?.cup),
      home: homeForm?.played ? homeForm : match.formDna?.home || emptyDna(),
      away: awayForm?.played ? awayForm : match.formDna?.away || emptyDna(),
    };
  }
  if (!match.teamNews?.available && (homeCache || awayCache)) {
    next.teamNews = {
      available: Boolean(homeCache?.regulars?.length || awayCache?.regulars?.length || match.teamNews?.available),
      cup: Boolean(match.teamNews?.cup),
      competition: match.league,
      sources: ['rotation-baselines'],
      home: newsFromCache(match.home, homeCache, match.teamNews?.home),
      away: newsFromCache(match.away, awayCache, match.teamNews?.away),
    };
  }
  return next;
}

export function evaluateStreakEligibility(match, { now = new Date(), cache = null } = {}) {
  const enriched = cache ? attachCachedTeamDna(match, cache) : match;
  const dates = streakDateMeta(enriched?.kickoff, now);
  const focus = streakFocus(enriched);
  const judged = evaluateSquadVerdict({ ...enriched, top: focus || enriched?.top });
  const homeForm = enriched?.formDna?.home || null;
  const awayForm = enriched?.formDna?.away || null;
  const homeNews = enriched?.teamNews?.home || null;
  const awayNews = enriched?.teamNews?.away || null;
  const hasForm = Boolean(homeForm?.played || awayForm?.played);
  const hasNews = Boolean(enriched?.teamNews?.available);
  const reasons = [];
  const flags = [...(judged.flags || [])];

  const scoring = isScoringStreak(focus);
  const backed = backedStreakSide(enriched, focus);
  const backedForm = backed === 'away' ? awayForm : homeForm;
  const backedNews = backed === 'away' ? awayNews : homeNews;
  const highFts = isHighFts(homeForm, HIGH_FTS) || isHighFts(awayForm, HIGH_FTS) || isHighFts(backedForm, HIGH_FTS);
  const severeFts = isHighFts(homeForm, SEVERE_FTS) || isHighFts(awayForm, SEVERE_FTS) || isHighFts(backedForm, SEVERE_FTS);
  const cold = isColdForm(backedForm) || (backed !== 'away' && isColdForm(homeForm) && focus?.pick === 'home') || (backed !== 'home' && isColdForm(awayForm) && focus?.pick === 'away');
  const injury = injuryAlert(homeNews) || injuryAlert(awayNews) || injuryAlert(backedNews);
  const rotation = rotationAlert(homeNews) || rotationAlert(awayNews) || Boolean(enriched?.teamNews?.cup && (homeNews?.xiStatus === 'predicted' || awayNews?.xiStatus === 'predicted'));

  if (judged.verdict === 'downgrade' || judged.excludeFromSlips || judged.trapAlert) {
    reasons.push(...plainReasons(judged, { highFts, severeFts, cold, injury, rotation }));
  } else if (severeFts && scoring) {
    reasons.push('High FTS rate');
  } else if (cold && (focus?.market === '1x2' || focus?.market === 'dnb')) {
    reasons.push('Cold recent form');
  } else if (injury) {
    reasons.push('Key injury / rotation alert');
  } else if (rotation) {
    reasons.push('Key injury / rotation alert');
  } else if (judged.verdict === 'flag') {
    reasons.push(...plainReasons(judged, { highFts, severeFts, cold, injury, rotation }));
  }

  let eligibility = 'eligible';
  if (
    judged.verdict === 'downgrade'
    || judged.excludeFromSlips
    || judged.trapAlert
    || (severeFts && scoring)
    || (cold && (focus?.market === '1x2' || focus?.market === 'dnb') && (backedForm?.ppg == null || backedForm.ppg <= 0.6))
  ) {
    eligibility = 'excluded';
  } else if (
    judged.verdict === 'flag'
    || highFts
    || cold
    || injury
    || rotation
    || (!hasForm && !hasNews)
  ) {
    eligibility = 'flagged';
  } else if (judged.verdict === 'confirm' || (hasForm && (isStrongForm(backedForm) || isLowFts(backedForm) || isLowFts(homeForm) || isLowFts(awayForm)))) {
    eligibility = 'eligible';
  } else if (hasForm || hasNews) {
    eligibility = 'eligible';
  }

  if (eligibility === 'eligible' && !reasons.length) reasons.push('Form & FTS verified');
  if (eligibility === 'flagged' && !reasons.length) {
    reasons.push(!hasForm && !hasNews ? 'Form/News/FTS not verified' : 'Caution: Form, News, or FTS needs a closer look');
  }
  if (eligibility === 'excluded' && !reasons.length) reasons.push('Failed Form, News, or FTS filter');

  return {
    eligibility,
    confirmed: eligibility === 'eligible',
    flagged: eligibility === 'flagged',
    excluded: eligibility === 'excluded',
    dnaReasons: unique(reasons).slice(0, 4),
    formSummary: formSummary(homeForm, awayForm),
    ftsSummary: ftsSummary(homeForm, awayForm),
    newsSummary: newsSummary(enriched, judged, homeNews, awayNews),
    flags: unique(flags),
    verdict: judged.verdict,
    squadVerdict: judged.available ? judged : enriched?.squadVerdict || judged,
    formDna: enriched?.formDna || null,
    teamNews: enriched?.teamNews || null,
    ...dates,
  };
}

export function applyStreakDna(matches, { now = new Date(), cache = null } = {}) {
  return (matches || []).map((match) => {
    if (!(match?.streaks || []).length) return match;
    const streakDna = evaluateStreakEligibility(match, { now, cache });
    return {
      ...match,
      formDna: streakDna.formDna || match.formDna || null,
      teamNews: streakDna.teamNews || match.teamNews || null,
      streakDna,
      dateKey: streakDna.dateKey,
      kickoffIso: streakDna.kickoffIso,
      dateLabel: streakDna.dateLabel,
      dateBucket: streakDna.dateBucket,
    };
  });
}

export function unmatchedStreakFixtures(fixtures, matches) {
  return (fixtures || []).filter((fixture) => fixture?.home && fixture?.away && !matchFixture(fixture, matches || [], { windowHours: 6 }));
}

export function streakMatchFromFixture(fixture, index = 0) {
  const date = streakDateMeta(fixture.kickoff);
  const pick = fixture.streakPick || null;
  return {
    id: `streak:${normalizeKey(fixture.home)}|${normalizeKey(fixture.away)}|${date.dateKey || index}`,
    home: fixture.home,
    away: fixture.away,
    kickoff: fixture.kickoff,
    league: fixture.league || 'Football',
    odds: {},
    markets: fixture.markets || {},
    top: pick ? { market: pick.market, pick: pick.pick, label: pick.label, sources: 1, agreement: 1, sportyOdds: null } : null,
    sourceCount: 1,
    contributingSources: ['betexplorer_streaks'],
    streaks: fixture.streaks || [],
    streakScore: fixture.streakScore || 0,
    streakPick: pick,
    streakOnly: true,
    ...date,
  };
}

export function buildStreakBoard(matches, extras = [], { now = new Date(), cache = null } = {}) {
  const rows = [...(matches || []).filter((match) => (match.streaks || []).length), ...(extras || [])];
  return applyStreakDna(rows, { now, cache }).map((match) => toStreakCard(match, now));
}

export function toStreakCard(match, now = new Date()) {
  const dna = match.streakDna || evaluateStreakEligibility(match, { now });
  const focus = streakFocus(match);
  return {
    id: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    dateKey: dna.dateKey,
    kickoffIso: dna.kickoffIso,
    dateLabel: dna.dateLabel,
    dateBucket: dna.dateBucket,
    streaks: match.streaks || [],
    streakScore: match.streakScore || 0,
    streakPick: match.streakPick || null,
    eligibility: dna.eligibility,
    dnaReasons: dna.dnaReasons,
    formSummary: dna.formSummary,
    ftsSummary: dna.ftsSummary,
    newsSummary: dna.newsSummary,
    formDna: match.formDna || dna.formDna || null,
    teamNews: match.teamNews || dna.teamNews || null,
    squadVerdict: dna.squadVerdict || match.squadVerdict || null,
    streakOnly: Boolean(match.streakOnly),
    markets: match.markets || {},
    odds: match.odds || {},
    top: focus,
  };
}

export function summarizeStreaks(rows) {
  const list = rows || [];
  const count = (fn) => list.filter(fn).length;
  return {
    total: list.length,
    eligible: count((row) => row.eligibility === 'eligible'),
    flagged: count((row) => row.eligibility === 'flagged'),
    excluded: count((row) => row.eligibility === 'excluded'),
    today: count((row) => row.dateBucket === 'today'),
    longWeek: count((row) => row.dateBucket === 'today' || row.dateBucket === 'longWeek'),
    allDates: list.length,
    todayEligible: count((row) => row.dateBucket === 'today' && row.eligibility !== 'excluded'),
    longWeekEligible: count((row) => (row.dateBucket === 'today' || row.dateBucket === 'longWeek') && row.eligibility !== 'excluded'),
    allEligible: count((row) => row.eligibility !== 'excluded'),
  };
}

export function isEligibleStreak(match, { strict = false } = {}) {
  const eligibility = match?.streakDna?.eligibility || match?.eligibility;
  if (!eligibility) return true;
  if (eligibility === 'excluded') return false;
  if (strict) return eligibility === 'eligible';
  return eligibility === 'eligible' || eligibility === 'flagged';
}

export function inStreakDateWindow(match, window, now = new Date()) {
  const bucket = match?.streakDna?.dateBucket || match?.dateBucket || streakDateMeta(match?.kickoff, now).dateBucket;
  if (window === 'today') return bucket === 'today';
  if (window === 'tomorrow') {
    const todayKey = accraDateKey(now);
    const kickoffKey = match?.streakDna?.dateKey || match?.dateKey || streakDateMeta(match?.kickoff, now).dateKey;
    return Boolean(todayKey && kickoffKey && kickoffKey === addTomorrowKey(todayKey));
  }
  if (window === 'longWeek') return bucket === 'today' || bucket === 'longWeek';
  return true;
}

function addTomorrowKey(todayKey) {
  const start = Date.parse(`${todayKey}T00:00:00.000Z`);
  if (!Number.isFinite(start)) return null;
  return accraDateKey(new Date(start + 86400000));
}

function streakOdds(match, marketId, pick, market) {
  if (market?.pick === pick && Number(market.sportyOdds) > 1) return Number(market.sportyOdds);
  const key = MARKETS[marketId]?.odds?.[pick];
  const live = Number(match?.odds?.[key]);
  if (live > 1) return live;
  const stored = Number(match?.selections?.[marketId]?.outcomes?.[pick]?.odds);
  return stored > 1 ? stored : (Number(market?.sportyOdds) > 1 ? Number(market.sportyOdds) : null);
}

function lookupCacheTeam(cache, name) {
  let best = null;
  const needle = normalizeKey(name);
  for (const row of Object.values(cache.teams || {})) {
    const hay = normalizeKey(row.name);
    if (!hay || !needle) continue;
    const score = hay === needle ? 1 : hay.includes(needle) || needle.includes(hay) ? 0.9 : 0;
    if (score >= 0.82 && (!best || score > best.score)) best = { score, row };
  }
  return best?.row || null;
}

function newsFromCache(team, cache, existing) {
  if (existing?.out || existing?.xi) return existing;
  return {
    team,
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    xiStatus: null,
    xi: [],
    rotation: cache?.regulars?.length ? { core: cache.regulars.length, kept: cache.regulars.length, rested: 0, ratio: 1 } : null,
  };
}

function formSummary(homeForm, awayForm) {
  const home = formDnaLabel(homeForm);
  const away = formDnaLabel(awayForm);
  if (!home && !away) return 'Form DNA unavailable';
  return `${home || 'Form —'} vs ${away || 'Form —'}`;
}

function ftsSummary(homeForm, awayForm) {
  const home = homeForm?.ftsRate == null ? '—' : `${Math.round(homeForm.ftsRate * 100)}%`;
  const away = awayForm?.ftsRate == null ? '—' : `${Math.round(awayForm.ftsRate * 100)}%`;
  if (home === '—' && away === '—') return 'FTS DNA unavailable';
  return `FTS ${home} vs ${away}`;
}

function newsSummary(match, judged, homeNews, awayNews) {
  if (judged?.detail) return judged.detail;
  if (match?.squadVerdict?.detail) return match.squadVerdict.detail;
  const missing = [...named(homeNews), ...named(awayNews)].slice(0, 4);
  if (missing.length) return `Out: ${missing.join(', ')}`;
  if (match?.teamNews?.available) return 'Squad intel checked';
  return 'Squad news unavailable';
}

function named(news) {
  return [...(news?.out || []), ...(news?.suspended || [])].map((row) => row.name).filter(Boolean);
}

function plainReasons(judged, { highFts, severeFts, cold, injury, rotation }) {
  const reasons = [];
  if (severeFts || highFts || (judged.reasons || []).some((row) => /FTS/i.test(row))) reasons.push('High FTS rate');
  if (cold || (judged.reasons || []).some((row) => /cold form/i.test(row))) reasons.push('Cold recent form');
  if (injury || rotation || (judged.reasons || []).some((row) => /absence|rotation|out|injur/i.test(row))) {
    reasons.push('Key injury / rotation alert');
  }
  if (!reasons.length && judged.badge) reasons.push(judged.badge);
  if (!reasons.length && judged.reasons?.length) reasons.push(...judged.reasons);
  return reasons;
}

function isScoringStreak(focus) {
  if (!focus?.market || !focus?.pick) return false;
  if (focus.market === 'btts' && focus.pick === 'yes') return true;
  if (['ou15', 'ou25', 'ou35', 'homeOu05', 'homeOu15', 'awayOu05', 'awayOu15'].includes(focus.market) && String(focus.pick).startsWith('over')) return true;
  return false;
}

function backedStreakSide(match, focus) {
  if (!focus?.market || !focus?.pick) return null;
  if (focus.market === '1x2' || focus.market === 'dnb') {
    if (focus.pick === 'home' || focus.pick === 'away') return focus.pick;
  }
  if (focus.market === 'dc') {
    if (focus.pick === 'dc1x') return 'home';
    if (focus.pick === 'dcX2') return 'away';
  }
  if (focus.market === 'homeOu05' || focus.market === 'homeOu15') return 'home';
  if (focus.market === 'awayOu05' || focus.market === 'awayOu15') return 'away';
  const streak = (match?.streaks || [])[0];
  return streak?.side || null;
}

function injuryAlert(news) {
  if (!news) return false;
  return (news.missingDefenders || 0) >= 2 || Boolean(news.topScorerOut) || (news.missingAttackers || 0) >= 2 || ((news.out?.length || 0) + (news.suspended?.length || 0) >= 2);
}

function rotationAlert(news) {
  const rotation = news?.rotation;
  if (!rotation?.core) return false;
  const keep = rotation.kept / rotation.core;
  return rotation.rested >= 4 || keep <= 0.6;
}

function dayDiff(fromKey, toKey) {
  const from = Date.parse(`${fromKey}T00:00:00Z`);
  const to = Date.parse(`${toKey}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 99;
  return Math.round((to - from) / 86400000);
}

function unique(rows) {
  return [...new Set((rows || []).filter(Boolean))];
}

function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function emptyDna() {
  return { source: null, played: 0, last5: '', ftsRate: null };
}
