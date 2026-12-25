import { bookingSelection, MARKET_IDS, MARKETS } from './markets.mjs';
import { bttsYesMarket, isNgPick } from './avoid-ng.mjs';
import { isSrlMatch } from './srl.mjs';

export const MAX_ODDS_CAP = 1.42;
export const MIN_LEAGUE_SAMPLE = 8;
export const MIN_FORM_SAMPLE = 4;
export const CONSENSUS_MIN_SOURCES = 2;
export const CONSENSUS_MIN_AGREEMENT = 0.65;

export const GOAL_MARKETS = new Set([
  'ou15',
  'ou25',
  'ou35',
  'btts',
  'htou05',
  'htou15',
  'homeOu05',
  'homeOu15',
  'awayOu05',
  'awayOu15',
  'comboOu25Btts',
  'combo1x2Ou25',
  'comboDcOu15',
  'comboDcOu25',
  'combo1x2Btts',
  'comboDcBtts',
]);

export const FEED_RULES = {
  noSrl: true,
  noNg: true,
  maxOdds: MAX_ODDS_CAP,
  exceptionsRequireReasons: true,
  formXgFtsCore: true,
  leagueGoalBenchmarks: true,
  consensusFirst: true,
};

const STEP_DOWN_ORDER = [
  'dc',
  'dnb',
  'homeOu05',
  'awayOu05',
  'htou05',
  'ou15',
  'ou35',
  'htdc',
  'htou15',
  'homeOu15',
  'awayOu15',
  'ou25',
  '1x2',
  'btts',
  'ht1x2',
  'comboDcOu15',
  'comboDcOu25',
  'combo1x2Ou25',
  'comboDcBtts',
  'combo1x2Btts',
  'comboOu25Btts',
];

export function isGoalMarket(marketId) {
  return GOAL_MARKETS.has(String(marketId || ''));
}

export function pickOdds(row) {
  const value = Number(row?.sportyOdds ?? row?.odds);
  return Number.isFinite(value) && value > 1 ? value : null;
}

export function hasDocumentedException(row) {
  const exception = row?.oddsException;
  return Boolean(
    exception?.isException
    && Number(exception.odds) > MAX_ODDS_CAP
    && Number(exception.cap) === MAX_ODDS_CAP
    && String(exception.headline || '').trim()
    && Array.isArray(exception.reasons)
    && exception.reasons.filter((reason) => String(reason || '').trim()).length >= 3,
  );
}

export function isOverCap(row) {
  const odds = pickOdds(row);
  return odds != null && odds > MAX_ODDS_CAP + 1e-9;
}

export function allowsDisplayedPick(row) {
  if (!row?.pick && !row?.label) return false;
  if (isNgPick(row)) return false;
  const odds = pickOdds(row);
  if (odds == null) return false;
  if (odds <= MAX_ODDS_CAP + 1e-9) return true;
  return hasDocumentedException(row);
}

export function isUndocumentedOverCap(row) {
  return isOverCap(row) && !hasDocumentedException(row);
}

export function isConsensusPick(market) {
  return Boolean(
    market?.pick
    && !isNgPick(market)
    && Number(market.sources || 0) >= CONSENSUS_MIN_SOURCES
    && Number(market.agreement || 0) > 0,
  );
}

export function consensusLabel(market) {
  if (!market?.pick) return 'No consensus pick';
  const agreeing = Number(market.agreeing || 0);
  const sources = Number(market.sources || 0);
  const pctAgree = Math.round((Number(market.agreement) || 0) * 100);
  if (sources < CONSENSUS_MIN_SOURCES) return 'Waiting for multi-source consensus';
  return `${agreeing}/${sources} sources · ${pctAgree}% consensus`;
}

export function extractMatchXg(match) {
  const candidates = [
    match?.xg,
    match?.sources?.footystats?.xg,
    match?.footystats?.xg,
  ];
  for (const row of candidates) {
    const parsed = normalizeXg(row, row?.source || (match?.sources?.footystats?.xg ? 'footystats' : match?.xg?.source || 'live'));
    if (parsed) return parsed;
  }
  return {
    available: false,
    home: null,
    away: null,
    total: null,
    source: null,
    note: 'xG unavailable from live match stats or scrapers',
  };
}

export function matchDnaProfile(match) {
  const home = usableForm(match?.formDna?.home);
  const away = usableForm(match?.formDna?.away);
  const xg = extractMatchXg(match);
  const homeGoals = numberOrNull(home?.gfPg);
  const awayGoals = numberOrNull(away?.gfPg);
  const homeAgainst = numberOrNull(home?.gaPg);
  const awayAgainst = numberOrNull(away?.gaPg);
  const goalsTotal = homeGoals != null && awayGoals != null
    ? round2((homeGoals + awayGoals + (homeAgainst ?? awayGoals) + (awayAgainst ?? homeGoals)) / 2)
    : homeGoals != null || awayGoals != null
      ? round2((homeGoals ?? 0) + (awayGoals ?? 0))
      : null;
  const ftsRates = [home?.ftsRate, away?.ftsRate].filter((value) => value != null);
  const ppgValues = [home?.ppg, away?.ppg].filter((value) => value != null);
  return {
    available: Boolean(home || away || xg.available),
    home,
    away,
    xg,
    homePpg: numberOrNull(home?.ppg),
    awayPpg: numberOrNull(away?.ppg),
    homeFts: numberOrNull(home?.ftsRate),
    awayFts: numberOrNull(away?.ftsRate),
    homeGf: homeGoals,
    awayGf: awayGoals,
    homeGa: homeAgainst,
    awayGa: awayAgainst,
    matchGoals: goalsTotal,
    matchFts: ftsRates.length ? round4(ftsRates.reduce((sum, value) => sum + value, 0) / ftsRates.length) : null,
    matchForm: ppgValues.length ? round2(ppgValues.reduce((sum, value) => sum + value, 0) / ppgValues.length) : null,
    matchXg: xg.available ? xg.total : null,
  };
}

export function computeLeagueBaselines(matches) {
  const groups = new Map();
  for (const match of matches || []) {
    if (!match || isSrlMatch(match)) continue;
    const league = String(match.league || 'Football').trim() || 'Football';
    if (!groups.has(league)) groups.set(league, []);
    groups.get(league).push(match);
  }
  const baselines = {};
  for (const [league, rows] of groups.entries()) {
    baselines[league] = baselineFromMatches(league, rows);
  }
  return baselines;
}

export function leagueBaselineFor(match, baselines) {
  const league = String(match?.league || 'Football').trim() || 'Football';
  return baselines?.[league] || match?.leagueBaseline || emptyBaseline(league, 0);
}

export function leagueGoalBenchmark(match, market, baselines) {
  const profile = match?.dnaProfile || matchDnaProfile(match);
  const baseline = leagueBaselineFor(match, baselines);
  const matchXg = profile.matchXg;
  const matchGoals = profile.matchGoals;
  const matchFts = profile.matchFts;
  const matchForm = profile.matchForm;
  return {
    league: baseline.league,
    sample: baseline.sample,
    sufficient: baseline.sufficient,
    note: baseline.note,
    matchXg,
    leagueAvgXg: baseline.avgXg,
    xgDelta: delta(matchXg, baseline.avgXg),
    xgAvailable: Boolean(profile.xg?.available),
    matchGoals,
    leagueAvgGoals: baseline.avgGoals,
    goalsDelta: delta(matchGoals, baseline.avgGoals),
    matchFts,
    leagueAvgFts: baseline.avgFtsRate,
    ftsDelta: delta(matchFts, baseline.avgFtsRate),
    matchForm,
    leagueAvgForm: baseline.avgFormPpg,
    formDelta: delta(matchForm, baseline.avgFormPpg),
    market: market?.market || null,
    pick: market?.pick || null,
  };
}

export function scoreMarketDna(match, market, baselines) {
  const profile = match?.dnaProfile || matchDnaProfile(match);
  const benchmark = isGoalMarket(market?.market) ? leagueGoalBenchmark(match, market, baselines) : null;
  const reasons = [];
  let score = 0;
  let contradicts = false;

  if (!market?.pick) {
    return { score: -99, aligned: false, contradicts: true, reasons: ['No market pick'], benchmark, profile };
  }

  const home = profile.home;
  const away = profile.away;
  const backed = backedSide(market);

  if (home?.last5) reasons.push(`Home form ${home.last5} · PPG ${fmt(home.ppg)} · FTS ${pct(home.ftsRate)}`);
  else reasons.push('Home form unavailable');
  if (away?.last5) reasons.push(`Away form ${away.last5} · PPG ${fmt(away.ppg)} · FTS ${pct(away.ftsRate)}`);
  else reasons.push('Away form unavailable');

  if (profile.xg.available) {
    reasons.push(`xG ${fmt(profile.xg.home)}–${fmt(profile.xg.away)} (total ${fmt(profile.xg.total)}, ${profile.xg.source})`);
  } else {
    reasons.push(profile.matchGoals != null
      ? `xG unavailable; verified goals rate ${fmt(profile.matchGoals)} per match`
      : 'xG unavailable from live match stats or scrapers');
  }

  if (backed === 'home' || backed === 'away') {
    const backedForm = backed === 'home' ? home : away;
    const oppForm = backed === 'home' ? away : home;
    if (backedForm && oppForm && backedForm.ppg != null && oppForm.ppg != null) {
      if (backedForm.ppg + 0.15 >= oppForm.ppg) score += 2;
      else {
        score -= 2;
        if (isSideMarket(market)) contradicts = true;
      }
    }
    if (backedForm?.ftsRate != null && backedForm.ftsRate >= 0.5 && ['1x2', 'dnb', 'ht1x2'].includes(market.market)) {
      score -= 3;
      contradicts = true;
      reasons.push(`${backed === 'home' ? match.home : match.away} FTS ${pct(backedForm.ftsRate)} contradicts a side win`);
    }
    if (backedForm?.ppg != null && backedForm.ppg <= 0.6 && ['1x2', 'dnb', 'ht1x2'].includes(market.market)) {
      score -= 2;
      contradicts = true;
    }
  }

  if (isGoalMarket(market.market)) {
    const over = isOverPick(market);
    const under = isUnderPick(market);
    const bttsYes = market.market === 'btts' || String(market.pick).includes('Yes') || String(market.pick).includes('yes');
    const scoringRate = profile.matchXg ?? profile.matchGoals;
    const leagueRate = benchmark?.leagueAvgXg ?? benchmark?.leagueAvgGoals;
    if (scoringRate != null && leagueRate != null) {
      const above = scoringRate >= leagueRate + 0.15;
      const below = scoringRate <= leagueRate - 0.15;
      reasons.push(`Match ${profile.matchXg != null ? 'xG' : 'goals'} ${fmt(scoringRate)} vs league ${fmt(leagueRate)}`);
      if (over || bttsYes) {
        if (above) score += 3;
        if (below) {
          score -= 3;
          contradicts = true;
        }
      }
      if (under) {
        if (below) score += 3;
        if (above) {
          score -= 3;
          contradicts = true;
        }
      }
    } else if (benchmark && !benchmark.sufficient) {
      reasons.push(`League sample ${benchmark.sample} is too small for a full xG/goals baseline`);
    }

    if (profile.matchFts != null && benchmark?.leagueAvgFts != null) {
      reasons.push(`Match FTS ${pct(profile.matchFts)} vs league ${pct(benchmark.leagueAvgFts)}`);
      if ((over || bttsYes) && profile.matchFts >= Math.max(0.45, (benchmark.leagueAvgFts || 0) + 0.1)) {
        score -= 3;
        contradicts = true;
      }
      if (under && profile.matchFts >= (benchmark.leagueAvgFts || 0)) score += 2;
      if ((over || bttsYes) && profile.matchFts <= Math.min(0.25, benchmark.leagueAvgFts || 0.25)) score += 2;
    }

    if (market.market === 'homeOu05' || market.market === 'homeOu15') {
      if (profile.homeFts != null && profile.homeFts >= 0.5 && String(market.pick).startsWith('over')) {
        score -= 4;
        contradicts = true;
        reasons.push(`Home FTS ${pct(profile.homeFts)} contradicts Home Team Goals`);
      }
      if (profile.homeFts != null && profile.homeFts <= 0.2 && String(market.pick).startsWith('over')) score += 2;
    }
    if (market.market === 'awayOu05' || market.market === 'awayOu15') {
      if (profile.awayFts != null && profile.awayFts >= 0.5 && String(market.pick).startsWith('over')) {
        score -= 4;
        contradicts = true;
        reasons.push(`Away FTS ${pct(profile.awayFts)} contradicts Away Team Goals`);
      }
      if (profile.awayFts != null && profile.awayFts <= 0.2 && String(market.pick).startsWith('over')) score += 2;
    }
    if ((market.market === 'btts' || String(market.market).includes('Btts')) && (profile.homeFts >= 0.5 || profile.awayFts >= 0.5)) {
      score -= 4;
      contradicts = true;
      reasons.push('High FTS on either side contradicts BTTS Yes / GG');
    }
  }

  if (profile.matchForm != null && match?.leagueBaseline?.avgFormPpg != null) {
    reasons.push(`Match form PPG ${fmt(profile.matchForm)} vs league ${fmt(match.leagueBaseline.avgFormPpg)}`);
  }

  const aligned = !contradicts && score >= 0;
  return {
    score,
    aligned,
    contradicts,
    reasons: unique(reasons).slice(0, 8),
    benchmark,
    profile,
  };
}

export function qualifiesOddsException(match, market, dna, baselines) {
  const odds = pickOdds(market);
  if (odds == null || odds <= MAX_ODDS_CAP) return false;
  if (isNgPick(market) || isSrlMatch(match)) return false;
  if (match?.marketInvestigation?.verdict === 'trap' || match?.trap?.alert) return false;
  if (dna?.contradicts) return false;
  const sources = Number(market.sources || 0);
  const agreement = Number(market.agreement || 0);
  if (!isConsensusPick(market) || sources < 3 || agreement < 0.75) return false;
  if (!dna?.aligned && (dna?.score || 0) < 2) return false;
  if (!(match?.formDna?.home?.played >= MIN_FORM_SAMPLE || match?.formDna?.away?.played >= MIN_FORM_SAMPLE || match?.dnaProfile?.xg?.available)) {
    return false;
  }
  if (['1x2', 'dnb', 'ht1x2'].includes(market.market) && (market.pick === 'home' || market.pick === 'away')) {
    const backed = market.pick === 'away' ? match?.formDna?.away : match?.formDna?.home;
    if (!backed || (backed.wins5 || 0) < 2 || (backed.ppg || 0) < 1.6) return false;
  }
  if (match?.marketInvestigation?.triggered && match.marketInvestigation.verdict !== 'value') return false;
  if (isGoalMarket(market.market)) {
    const benchmark = dna?.benchmark || leagueGoalBenchmark(match, market, baselines);
    if (!goalMarketAlignsWithLeague(market, benchmark, match?.dnaProfile || matchDnaProfile(match))) return false;
  }
  return true;
}

export function buildOddsException(match, market, dna, baselines) {
  const odds = pickOdds(market);
  const reasons = exceptionReasons(match, market, dna, baselines);
  if (reasons.length < 3) return null;
  return {
    isException: true,
    odds,
    cap: MAX_ODDS_CAP,
    headline: `>1.42 Exception · ${market.label || market.pick} @ ${odds.toFixed(2)}`,
    reasons,
  };
}

export function selectCappedMarket(match, { marketIds = null, baselines = null, preferStepDown = true, consensusTop = null } = {}) {
  if (!match || isSrlMatch(match)) return null;
  const ids = marketIds || MARKET_IDS;
  const scored = ids
    .map((marketId) => marketRow(match, marketId))
    .filter((market) => isConsensusPick(market) && pickOdds(market) != null)
    .map((market) => decorateMarket(match, market, baselines));
  if (!scored.length && isConsensusPick(match.top) && pickOdds(match.top) != null) {
    scored.push(decorateMarket(match, match.top, baselines));
  }

  const underCap = scored
    .filter((market) => pickOdds(market) <= MAX_ODDS_CAP + 1e-9 && !market.dna?.contradicts)
    .sort(compareConsensusThenDna);
  const exceptions = scored
    .filter((market) => market.oddsException?.isException)
    .sort(compareConsensusThenDna);

  const rawTop = consensusTop
    || (match.top?.market ? scored.find((market) => market.market === match.top.market && market.pick === match.top.pick) : null)
    || scored.slice().sort(compareConsensusThenDna)[0]
    || null;

  if (rawTop && isConsensusPick(rawTop) && pickOdds(rawTop) <= MAX_ODDS_CAP + 1e-9 && !rawTop.dna?.contradicts) {
    return rawTop;
  }
  if (preferStepDown && underCap.length) {
    const stepped = preferSaferConsensus(underCap, rawTop || match.top);
    if (stepped) return stepped;
  }
  if (rawTop?.oddsException?.isException) return rawTop;
  if (exceptions.length) return exceptions[0];
  return null;
}

export function capMarketView(match, market, { marketIds = null, baselines = null } = {}) {
  if (!match) return null;
  const current = market?.market ? decorateMarket(match, marketRow(match, market.market) || market, baselines) : null;
  if (current && isConsensusPick(current) && allowsDisplayedPick(current) && !current.dna?.contradicts) return current;
  if (current && current.oddsException?.isException) return current;
  return selectCappedMarket(match, {
    marketIds: marketIds || (market?.market ? relatedMarkets(market.market) : null),
    baselines,
    consensusTop: current && isConsensusPick(current) ? current : null,
  });
}

export function preferredCappedMarket(match, baselines = null) {
  if (match?.standingRulesApplied && match.top?.pick && isConsensusPick(match.top) && allowsDisplayedPick(match.top) && !match.top?.dna?.contradicts) {
    return match.markets?.[match.top.market]?.pick === match.top.pick
      ? { ...match.markets[match.top.market], ...pickMeta(match.top) }
      : match.top;
  }
  return selectCappedMarket(match, { baselines: baselines || match?.leagueBaselines || null });
}

export function applyStandingRulesToMatch(match, baselines) {
  if (!match || isSrlMatch(match)) return match;
  const xg = extractMatchXg(match);
  const dnaProfile = matchDnaProfile({ ...match, xg });
  const leagueBaseline = leagueBaselineFor(match, baselines);
  const next = {
    ...match,
    xg,
    dnaProfile,
    leagueBaseline,
  };

  const markets = { ...(next.markets || {}) };
  for (const marketId of MARKET_IDS) {
    const market = marketId === 'btts' ? (bttsYesMarket(next) || markets[marketId]) : markets[marketId];
    if (!market?.pick || isNgPick(market)) continue;
    const filled = marketRow(next, marketId) || market;
    markets[marketId] = decorateMarket(next, { ...filled, market: marketId }, baselines);
  }
  next.markets = markets;

  const rawTop = next.top;
  const capped = selectCappedMarket(next, { baselines });
  const dna = capped ? scoreMarketDna(next, capped, baselines) : scoreMarketDna(next, rawTop, baselines);
  next.dnaDecision = {
    consensus: consensusLabel(capped || rawTop),
    agreeing: capped?.agreeing ?? rawTop?.agreeing ?? 0,
    sources: capped?.sources ?? rawTop?.sources ?? 0,
    agreement: capped?.agreement ?? rawTop?.agreement ?? null,
    form: formSummary(dnaProfile),
    xg: dnaProfile.xg,
    fts: ftsSummary(dnaProfile),
    reasons: [
      consensusLabel(capped || rawTop),
      ...(dna.reasons || []),
    ],
    aligned: Boolean(dna.aligned),
    contradicts: Boolean(dna.contradicts),
    score: dna.score,
    chosenMarket: capped?.market || null,
    chosenPick: capped?.pick || null,
    steppedDownFrom: rawTop && capped && (rawTop.market !== capped.market || rawTop.pick !== capped.pick)
      ? { market: rawTop.market, pick: rawTop.pick, label: rawTop.label, odds: pickOdds(rawTop) }
      : null,
  };
  next.leagueGoalBenchmark = capped && isGoalMarket(capped.market)
    ? leagueGoalBenchmark(next, capped, baselines)
    : leagueGoalBenchmark(next, { market: 'ou25', pick: 'over' }, baselines);

  if (capped?.pick && isConsensusPick(capped)) {
    next.top = {
      ...(next.top || {}),
      ...capped,
    };
  } else {
    next.excludeFromLocks = true;
    next.excludeFromSlips = true;
    next.top = capped?.pick ? capped : null;
  }

  if (dna.contradicts && (!capped || capped.dna?.contradicts)) {
    next.excludeFromLocks = true;
    next.excludeFromSlips = true;
  }

  next.betexPick = capNamedPick(next, next.betexPick, baselines);
  next.betkingPick = capNamedPick(next, next.betkingPick, baselines);
  if (next.streakPick) {
    const streakMarket = capMarketView(next, {
      market: next.streakPick.market,
      pick: next.streakPick.pick,
      label: next.streakPick.label,
      sportyOdds: next.markets?.[next.streakPick.market]?.sportyOdds,
    }, { baselines });
    if (streakMarket?.pick) {
      next.streakPick = { market: streakMarket.market, pick: streakMarket.pick, label: streakMarket.label };
    }
  }
  if (next.dcAlternative && Number(next.dcAlternative.odds) > MAX_ODDS_CAP) {
    next.dcAlternative = null;
  }
  if (next.squadVerdict?.recommended && Number(next.squadVerdict.recommended.odds) > MAX_ODDS_CAP) {
    next.squadVerdict = { ...next.squadVerdict, recommended: capped?.pick ? {
      market: capped.market,
      pick: capped.pick,
      label: capped.label,
      shortLabel: capped.label,
      odds: pickOdds(capped),
    } : null };
  }
  next.standingRulesApplied = true;
  next.oddsException = next.top?.oddsException || null;
  return next;
}

export function applyStandingRules(matches, { baselines = null } = {}) {
  const rows = (matches || []).filter((match) => !isSrlMatch(match));
  const leagueBaselines = baselines || computeLeagueBaselines(rows);
  return {
    leagueBaselines,
    matches: rows.map((match) => applyStandingRulesToMatch(match, leagueBaselines)),
  };
}

export function applyStandingRulesToFeed(feed) {
  if (!feed || !Array.isArray(feed.matches)) return feed;
  const applied = applyStandingRules(feed.matches, { baselines: feed.leagueBaselines || null });
  return {
    ...feed,
    matches: applied.matches,
    leagueBaselines: applied.leagueBaselines,
    rules: { ...(feed.rules || {}), ...FEED_RULES },
  };
}

export function filterCappedLegs(legs, matchesById = null) {
  const rows = [];
  for (const leg of legs || []) {
    if (isSrlMatch(leg) || isNgPick(leg)) continue;
    const match = matchesById?.get?.(leg.matchId || leg.eventId) || null;
    const source = match?.markets?.[leg.market] || match?.top || leg;
    const candidate = {
      ...leg,
      pick: leg.pick || source.pick,
      label: leg.label || source.label,
      odds: leg.odds ?? source.sportyOdds,
      sportyOdds: leg.odds ?? source.sportyOdds,
      oddsException: leg.oddsException || source.oddsException || match?.oddsException || null,
    };
    if (!allowsDisplayedPick(candidate)) continue;
    if (match && !isConsensusPick(source) && !isConsensusPick(match.top) && Number(leg.sources || 0) < CONSENSUS_MIN_SOURCES) continue;
    rows.push({
      ...leg,
      oddsException: candidate.oddsException || null,
    });
  }
  return rows;
}

function decorateMarket(match, market, baselines) {
  const dna = scoreMarketDna(match, market, baselines);
  const next = {
    ...market,
    dna: {
      score: dna.score,
      aligned: dna.aligned,
      contradicts: dna.contradicts,
      reasons: dna.reasons,
    },
    leagueGoalBenchmark: isGoalMarket(market.market) ? dna.benchmark : market.leagueGoalBenchmark || null,
    oddsException: null,
  };
  if (isOverCap(next) && qualifiesOddsException(match, next, dna, baselines)) {
    next.oddsException = buildOddsException(match, next, dna, baselines);
  }
  next.eligible = isConsensusPick(next) && allowsDisplayedPick(next) && !dna.contradicts;
  return next;
}

function capNamedPick(match, pick, baselines) {
  if (!pick?.pick && !pick?.market) return pick || null;
  const market = match.markets?.[pick.market];
  const current = {
    ...(market || {}),
    market: pick.market,
    pick: pick.pick,
    label: pick.label || market?.label,
    sportyOdds: pick.odds ?? market?.sportyOdds,
    odds: pick.odds ?? market?.sportyOdds,
    agreement: pick.agreement ?? market?.agreement,
    sources: pick.sources ?? market?.sources,
    booking: pick.booking || market?.booking,
  };
  const capped = capMarketView(match, current, { baselines });
  if (!capped?.pick) return null;
  return {
    market: capped.market,
    pick: capped.pick,
    label: capped.label,
    odds: pickOdds(capped),
    agreement: capped.agreement ?? pick.agreement,
    sources: capped.sources ?? pick.sources,
    booking: capped.booking || bookingSelection(match, capped.market, capped.pick) || pick.booking,
    oddsException: capped.oddsException || null,
  };
}

function marketRow(match, marketId) {
  if (marketId === 'btts') return bttsYesMarket(match);
  const market = match?.markets?.[marketId];
  if (!market?.pick || isNgPick(market)) return null;
  const odds = pickOdds(market) ?? oddsFromMatch(match, marketId, market.pick);
  return {
    ...market,
    market: marketId,
    sportyOdds: odds,
    booking: market.booking || bookingSelection(match, marketId, market.pick),
  };
}

function oddsFromMatch(match, marketId, pick) {
  const key = MARKETS[marketId]?.odds?.[pick];
  const value = Number(match?.odds?.[key]);
  return Number.isFinite(value) && value > 1 ? value : null;
}

function preferSaferConsensus(underCap, rawTop) {
  const consensus = (underCap || []).filter((market) => isConsensusPick(market));
  if (!consensus.length) return null;
  if (!rawTop?.market) return consensus.sort(compareConsensusThenDna)[0] || null;
  const related = relatedMarkets(rawTop.market);
  const preferred = consensus.filter((market) => related.includes(market.market)).sort(compareConsensusThenDna);
  return preferred[0] || consensus.sort(compareConsensusThenDna)[0] || null;
}

function relatedMarkets(marketId) {
  if (marketId === '1x2' || marketId === 'dnb' || marketId === 'ht1x2') return ['dc', 'dnb', 'htdc', 'homeOu05', 'awayOu05', 'ou15'];
  if (marketId === 'dc' || marketId === 'htdc') return ['dc', 'dnb', 'htdc', 'ou15'];
  if (isGoalMarket(marketId)) return ['ou15', 'ou35', 'homeOu05', 'awayOu05', 'htou05', 'htou15', 'ou25', 'dc'];
  return STEP_DOWN_ORDER;
}

function compareConsensusThenDna(a, b) {
  const aDna = a.dna?.score || 0;
  const bDna = b.dna?.score || 0;
  const aOrder = STEP_DOWN_ORDER.indexOf(a.market);
  const bOrder = STEP_DOWN_ORDER.indexOf(b.market);
  return (b.sources || 0) - (a.sources || 0)
    || (b.agreement || 0) - (a.agreement || 0)
    || (b.agreeing || 0) - (a.agreeing || 0)
    || bDna - aDna
    || (aOrder === -1 ? 99 : aOrder) - (bOrder === -1 ? 99 : bOrder)
    || (pickOdds(a) || 99) - (pickOdds(b) || 99);
}

function exceptionReasons(match, market, dna, baselines) {
  const profile = match?.dnaProfile || matchDnaProfile(match);
  const benchmark = dna?.benchmark || (isGoalMarket(market.market) ? leagueGoalBenchmark(match, market, baselines) : null);
  const reasons = [];
  reasons.push(`Multi-source consensus ${market.agreeing || 0}/${market.sources || 0} (${Math.round((market.agreement || 0) * 100)}%) on ${market.label || market.pick}`);
  if (profile.home?.last5 || profile.away?.last5) {
    reasons.push(`Form DNA ${profile.home?.last5 || '—'} vs ${profile.away?.last5 || '—'}; PPG ${fmt(profile.homePpg)} / ${fmt(profile.awayPpg)}`);
  }
  if (profile.xg.available) {
    reasons.push(`Live xG ${fmt(profile.xg.home)}–${fmt(profile.xg.away)} supports ${market.label || market.pick}`);
  } else if (profile.matchGoals != null) {
    reasons.push(`xG unavailable; verified goals rate ${fmt(profile.matchGoals)} supports ${market.label || market.pick}`);
  }
  if (profile.matchFts != null) reasons.push(`FTS DNA ${pct(profile.homeFts)} vs ${pct(profile.awayFts)}`);
  if (benchmark) {
    reasons.push(`League ${benchmark.league}: match ${benchmark.xgAvailable ? 'xG' : 'goals'} ${fmt(benchmark.matchXg ?? benchmark.matchGoals)} vs avg ${fmt(benchmark.leagueAvgXg ?? benchmark.leagueAvgGoals)}; FTS ${pct(benchmark.matchFts)} vs ${pct(benchmark.leagueAvgFts)}; form ${fmt(benchmark.matchForm)} vs ${fmt(benchmark.leagueAvgForm)}`);
  }
  if (match?.marketInvestigation?.verdict === 'value') {
    reasons.push(`High-odds investigation cleared: ${match.marketInvestigation.headline || 'Verified Value'}`);
  } else {
    reasons.push('High-odds investigation not a Market Trap');
  }
  for (const reason of dna?.reasons || []) reasons.push(reason);
  return unique(reasons).slice(0, 8);
}

function goalMarketAlignsWithLeague(market, benchmark, profile) {
  if (!benchmark) return false;
  const scoring = profile.matchXg ?? profile.matchGoals;
  const league = benchmark.leagueAvgXg ?? benchmark.leagueAvgGoals;
  if (scoring == null || league == null) return Boolean(benchmark.sufficient === false && profile.matchFts != null);
  if (isOverPick(market) || market.market === 'btts' || String(market.pick).toLowerCase().includes('yes')) {
    return scoring + 1e-9 >= league && (profile.matchFts == null || benchmark.leagueAvgFts == null || profile.matchFts <= benchmark.leagueAvgFts + 0.05);
  }
  if (isUnderPick(market)) {
    return scoring <= league + 1e-9;
  }
  return true;
}

function baselineFromMatches(league, rows) {
  const xg = [];
  const goals = [];
  const form = [];
  const fts = [];
  for (const match of rows) {
    const profile = match.dnaProfile || matchDnaProfile(match);
    if (profile.matchXg != null) xg.push(profile.matchXg);
    if (profile.matchGoals != null) goals.push(profile.matchGoals);
    if (profile.matchForm != null) form.push(profile.matchForm);
    if (profile.matchFts != null) fts.push(profile.matchFts);
  }
  const sample = Math.max(xg.length, goals.length, form.length, fts.length, rows.length);
  const sufficient = sample >= MIN_LEAGUE_SAMPLE;
  return {
    league,
    sample,
    sufficient,
    avgXg: mean(xg),
    avgGoals: mean(goals),
    avgFormPpg: mean(form),
    avgFtsRate: mean(fts),
    xgSample: xg.length,
    goalsSample: goals.length,
    formSample: form.length,
    ftsSample: fts.length,
    note: sufficient ? null : `Small sample (${sample} matches); baselines use only verified live rows`,
  };
}

function emptyBaseline(league, sample) {
  return {
    league,
    sample,
    sufficient: false,
    avgXg: null,
    avgGoals: null,
    avgFormPpg: null,
    avgFtsRate: null,
    xgSample: 0,
    goalsSample: 0,
    formSample: 0,
    ftsSample: 0,
    note: 'No verified league sample yet',
  };
}

function normalizeXg(row, source) {
  if (!row || typeof row !== 'object') return null;
  const home = numberOrNull(row.home ?? row.homeXg ?? row.xgHome);
  const away = numberOrNull(row.away ?? row.awayXg ?? row.xgAway);
  if (home == null || away == null) return null;
  return {
    available: true,
    home,
    away,
    total: round2(home + away),
    source: row.source || source || 'live',
    note: null,
  };
}

function usableForm(dna) {
  if (!dna || !(dna.played >= MIN_FORM_SAMPLE)) return dna?.played ? dna : null;
  return dna;
}

function backedSide(market) {
  if (!market?.pick) return null;
  if (['1x2', 'dnb', 'ht1x2'].includes(market.market)) {
    if (market.pick === 'home' || market.pick === 'away') return market.pick;
    return 'draw';
  }
  if (market.market === 'dc' || market.market === 'htdc') {
    if (market.pick === 'dc1x') return 'home';
    if (market.pick === 'dcX2') return 'away';
  }
  if (String(market.market).startsWith('home')) return 'home';
  if (String(market.market).startsWith('away')) return 'away';
  return null;
}

function isSideMarket(market) {
  return ['1x2', 'dnb', 'ht1x2', 'dc', 'htdc'].includes(market?.market);
}

function isOverPick(market) {
  return String(market?.pick || '').toLowerCase().includes('over');
}

function isUnderPick(market) {
  return String(market?.pick || '').toLowerCase().includes('under');
}

function formSummary(profile) {
  return `${profile.home?.last5 || '—'} vs ${profile.away?.last5 || '—'}`;
}

function ftsSummary(profile) {
  return `FTS ${pct(profile.homeFts)} vs ${pct(profile.awayFts)}`;
}

function pickMeta(top) {
  return {
    oddsException: top.oddsException || null,
    dna: top.dna || null,
    leagueGoalBenchmark: top.leagueGoalBenchmark || null,
  };
}

function mean(values) {
  if (!values.length) return null;
  return round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function delta(left, right) {
  if (left == null || right == null) return null;
  return round2(left - right);
}

function unique(rows) {
  return [...new Set((rows || []).map((row) => String(row || '').trim()).filter(Boolean))];
}

function numberOrNull(value) {
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

function fmt(value) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2);
}

function pct(rate) {
  return rate == null || !Number.isFinite(Number(rate)) ? '—' : `${Math.round(Number(rate) * 100)}%`;
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function round4(value) {
  return Math.round(Number(value) * 10000) / 10000;
}
