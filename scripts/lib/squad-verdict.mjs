import { bookingSelection } from './markets.mjs';
import {
  formDnaLabel,
  isColdForm,
  isHighFts,
  isLowFts,
  isStrongForm,
} from './form-dna.mjs';

export const SHORT_FAVORITE_MAX = 1.65;
export const MID_PRICE_MAX = 2.4;
export const HIGH_FTS = 0.5;
export const SEVERE_FTS = 0.6;
export const FULL_STRENGTH_KEEP = 0.8;
export const HEAVY_ROTATION_KEEP = 0.6;

const FRAGILE_MARKETS = new Set(['1x2', 'dnb', 'ht1x2']);
const GOALS_OVER_MARKETS = new Set(['ou15', 'ou25', 'ou35', 'btts', 'homeOu05', 'homeOu15', 'awayOu05', 'awayOu15', 'htou05', 'htou15']);

export function pickOddsBand(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || n <= 1) return 'unknown';
  if (n <= SHORT_FAVORITE_MAX) return 'short';
  if (n <= MID_PRICE_MAX) return 'mid';
  return 'long';
}

export function isFragileMarketPick(top) {
  if (!top?.market || !top?.pick) return false;
  if (FRAGILE_MARKETS.has(top.market)) return true;
  if ((top.market === 'ou25' || top.market === 'ou15' || top.market === 'ou35') && String(top.pick).startsWith('under')) return true;
  if (top.market === 'dc') return false;
  return false;
}

export function evaluateSquadVerdict(match) {
  const top = match?.top;
  const homeNews = match?.teamNews?.home || emptyNews();
  const awayNews = match?.teamNews?.away || emptyNews();
  const homeForm = match?.formDna?.home || null;
  const awayForm = match?.formDna?.away || null;
  const hasSquad = Boolean(match?.teamNews?.available);
  const hasForm = Boolean(homeForm?.played || awayForm?.played);
  if (!top?.pick || (!hasSquad && !hasForm)) {
    return emptyVerdict();
  }

  const odds = Number(top.sportyOdds);
  const band = pickOddsBand(odds);
  const backed = backedSide(match, top);
  const backedNews = backed === 'away' ? awayNews : homeNews;
  const oppNews = backed === 'away' ? homeNews : awayNews;
  const backedForm = backed === 'away' ? awayForm : homeForm;
  const oppForm = backed === 'away' ? homeForm : awayForm;
  const cup = Boolean(match?.teamNews?.cup || match?.formDna?.cup);
  const flags = [];
  const reasons = [];

  const homeHeavy = isHeavyRotation(homeNews);
  const awayHeavy = isHeavyRotation(awayNews);
  const backedHeavy = backed === 'draw' ? (homeHeavy || awayHeavy) : isHeavyRotation(backedNews);
  const oppHeavy = backed === 'home' ? awayHeavy : backed === 'away' ? homeHeavy : false;
  const backedCrisis = hasInjuryCrisis(backedNews);
  const backedAttackOut = hasAttackCrisis(backedNews);
  const oppCrisis = hasInjuryCrisis(oppNews);
  const rotationRisk = cup && (
    backedHeavy
    || homeNews.xiStatus === 'predicted'
    || awayNews.xiStatus === 'predicted'
    || (backedNews.rotation?.rested || 0) >= 2
  );

  if (backedHeavy) flags.push('YOUTH_OR_HEAVY_ROTATION');
  if (backedCrisis) flags.push('KEY_INJURY_CRISIS');
  if (backedAttackOut) flags.push('KEY_ATTACKER_OUT');
  if (oppHeavy) flags.push('OPPONENT_ROTATION');
  if (match?.steam?.confirmed && (homeHeavy || awayHeavy) && (homeNews.xiStatus === 'confirmed' || awayNews.xiStatus === 'confirmed')) {
    flags.push('LINEUP_REVERSE_STEAM');
  }

  const highFtsBacked = isHighFts(backedForm, HIGH_FTS);
  const severeFtsBacked = isHighFts(backedForm, SEVERE_FTS);
  const highFtsHome = isHighFts(homeForm, HIGH_FTS);
  const highFtsAway = isHighFts(awayForm, HIGH_FTS);
  const severeFtsEither = isHighFts(homeForm, SEVERE_FTS) || isHighFts(awayForm, SEVERE_FTS);
  const coldBacked = isColdForm(backedForm);
  const strongBacked = isStrongForm(backedForm);
  const scoringPick = isScoringPick(top, backed);
  const defensivePick = isDefensivePick(top);

  if (highFtsBacked || highFtsHome || highFtsAway) flags.push('HIGH_FTS');
  if (coldBacked) flags.push('COLD_FORM');
  if (strongBacked) flags.push('STRONG_FORM');

  let verdict = null;
  let delta = 0;
  let badge = null;
  let recommended = null;
  let trapAlert = false;
  let trapReason = null;

  const shortFragile = band === 'short' && isFragileMarketPick(top);
  const aggressiveOdds = band === 'short' || (band === 'mid' && isFragileMarketPick(top));

  const downgradeRotation = cup && backedHeavy && (shortFragile || top.market === '1x2' || (top.market === 'ou25' && top.pick === 'under'));
  const downgradeInjury = (backedCrisis || backedAttackOut) && (shortFragile || scoringPick && severeSideNeed(top, backed));
  const downgradeFts = (severeFtsBacked && (scoringPick || (backed && top.market === '1x2' && band !== 'long')))
    || (severeFtsEither && (top.market === 'btts' && top.pick === 'yes' || top.market === 'ou25' && top.pick === 'over'));
  const downgradeCold = coldBacked && backed && (top.market === '1x2' || top.market === 'dnb') && band !== 'long';

  if (downgradeRotation || downgradeInjury || downgradeFts || downgradeCold) {
    verdict = 'downgrade';
    delta = shortFragile || severeFtsBacked || backedHeavy ? -15 : -10;
    if (downgradeRotation) reasons.push(rotationBadge(backedNews, 'Heavy Rotation'));
    if (downgradeInjury) reasons.push(absenceBadge(backedNews));
    if (downgradeFts) reasons.push(`FTS ${pct(backedForm?.ftsRate ?? Math.max(homeForm?.ftsRate || 0, awayForm?.ftsRate || 0))}`);
    if (downgradeCold) reasons.push(`Cold form ${backedForm?.last5 || ''}`.trim());
    recommended = downgradePick(match, top, { cup, backedHeavy, scoringPick, defensivePick });
    badge = recommended
      ? `Downgraded → ${recommended.shortLabel} · ${reasons[0] || 'Squad risk'}`
      : `Downgraded · ${reasons[0] || 'Squad risk'}`;
  } else if (
    rotationRisk
    || ((backedCrisis || countAbsences(backedNews) >= 2) && aggressiveOdds)
    || (highFtsBacked && (scoringPick || (backed && top.market === '1x2')))
    || (coldBacked && backed && top.market === '1x2')
    || ((highFtsHome || highFtsAway) && top.market === 'btts' && top.pick === 'yes')
  ) {
    verdict = 'flag';
    delta = -5;
    if (rotationRisk) reasons.push(cup ? 'Cup Rotation Risk' : 'Rotation Risk');
    if (countAbsences(backedNews) >= 2 || backedCrisis) reasons.push(absenceBadge(backedNews));
    if (highFtsBacked || highFtsHome || highFtsAway) reasons.push(`FTS ${pct(backedForm?.ftsRate ?? homeForm?.ftsRate ?? awayForm?.ftsRate)}`);
    if (coldBacked) reasons.push(`Cold form ${backedForm?.last5 || ''}`.trim());
    badge = reasons[0] || 'Squad Flag';
    if (rotationRisk && backedNews.rotation?.core) {
      badge = `Rotation Flag: ${backedNews.rotation.kept}/${backedNews.rotation.core} regulars`;
    } else if (countAbsences(backedNews) >= 2) {
      badge = absenceBadge(backedNews);
    }
  } else {
    const fullStrength = isFullStrength(backedNews);
    const formConfirm = strongBacked || (isLowFts(backedForm) && (backedForm?.ppg || 0) >= 1.6);
    const defensiveConfirm = defensivePick && (highFtsHome || highFtsAway || isHighFts(backedForm, HIGH_FTS) || isHighFts(oppForm, HIGH_FTS));
    const oddsAlign = (top.sources || 0) >= 2 && (top.agreement || 0) >= 0.65 && band !== 'unknown';
    if ((fullStrength || oppHeavy || formConfirm || defensiveConfirm) && (oddsAlign || formConfirm || defensiveConfirm) && !backedCrisis && !backedHeavy) {
      verdict = 'confirm';
      delta = oppHeavy || defensiveConfirm ? 8 : formConfirm && fullStrength ? 8 : 5;
      if (oppHeavy) badge = 'Opponent Rotated';
      else if (backedNews.xiStatus === 'confirmed' && fullStrength) badge = 'Confirmed XI · Full Strength';
      else if (fullStrength) badge = 'Full Strength';
      else if (defensiveConfirm) badge = 'Confirmed · High FTS DNA';
      else badge = 'Confirmed · Strong Form';
      reasons.push(badge);
    }
  }

  const shortFavorite = backed && top.market === '1x2' && band === 'short';
  if (shortFavorite && (backedHeavy || backedCrisis || severeFtsBacked || coldBacked) && (top.agreement || 0) >= 0.65) {
    trapAlert = true;
    trapReason = backedHeavy
      ? 'Consensus backs a short favourite that is heavily rotated'
      : backedCrisis
        ? 'Consensus backs a short favourite missing 2+ defenders'
        : severeFtsBacked
          ? 'Consensus backs a short favourite with a high verified FTS rate'
          : 'Consensus backs a short favourite on cold verified form';
  }

  const detail = squadDetailLine(match, homeNews, awayNews, homeForm, awayForm);
  const excludeFragile = verdict === 'downgrade' && (isFragileMarketPick(top) || scoringPick);
  return {
    available: true,
    verdict,
    badge,
    detail,
    flags,
    reasons,
    confidenceDelta: delta,
    adjustedConfidence: adjustedConfidence(top, delta),
    oddsBand: band,
    recommended,
    trapAlert,
    trapReason,
    excludeFromLocks: excludeFragile || trapAlert,
    excludeFromSlips: excludeFragile || trapAlert,
    formLine: formMatchLine(homeForm, awayForm),
  };
}

export function applySquadVerdicts(matches) {
  return (matches || []).map((match) => applySquadVerdict(match));
}

export function applySquadVerdict(match) {
  const squadVerdict = evaluateSquadVerdict(match);
  if (!squadVerdict.available) {
    return {
      ...match,
      formDna: match.formDna || null,
      teamNews: match.teamNews || null,
      squadVerdict: match.squadVerdict || null,
    };
  }

  let next = {
    ...match,
    squadVerdict,
    excludeFromLocks: Boolean(match.excludeFromLocks) || Boolean(squadVerdict.excludeFromLocks),
    excludeFromSlips: Boolean(match.excludeFromSlips) || Boolean(squadVerdict.excludeFromSlips),
  };

  if (squadVerdict.recommended?.market === 'dc' && !next.dcAlternative) {
    next = { ...next, dcAlternative: dcFromRecommended(match, squadVerdict.recommended) };
  }

  if (squadVerdict.trapAlert) {
    next = {
      ...next,
      trap: {
        ...(match.trap || {}),
        alert: true,
        market: match.trap?.market || '1x2',
        reason: squadVerdict.trapReason || match.trap?.reason || 'Squad intelligence flags a consensus trap',
      },
    };
  }

  return next;
}

function downgradePick(match, top, { cup, backedHeavy, scoringPick }) {
  if (cup && backedHeavy && top.market === 'ou25' && top.pick === 'under') {
    const overOdds = Number(match.odds?.over25);
    const ggOdds = Number(match.odds?.bttsYes);
    if (Number.isFinite(overOdds) && overOdds <= 2.15) {
      return recommendedMarket(match, 'ou25', 'over', 'Over 2.5', 'O2.5', overOdds);
    }
    if (Number.isFinite(ggOdds) && ggOdds <= 1.95) {
      return recommendedMarket(match, 'btts', 'yes', 'BTTS Yes', 'GG', ggOdds);
    }
  }
  if (top.market === '1x2' && (top.pick === 'home' || top.pick === 'away')) {
    const dcPick = top.pick === 'home' ? 'dc1x' : 'dcX2';
    const dcOdds = Number(match.odds?.[dcPick]);
    if (Number.isFinite(dcOdds) && dcOdds >= 1.01 && dcOdds <= 1.75) {
      const label = top.pick === 'home' ? `${match.home} 1X` : `${match.away} X2`;
      return recommendedMarket(match, 'dc', dcPick, label, 'DC', dcOdds);
    }
    const dnbOdds = Number(top.pick === 'home' ? match.odds?.dnbHome : match.odds?.dnbAway);
    if (Number.isFinite(dnbOdds) && dnbOdds > 1.05) {
      const label = top.pick === 'home' ? `${match.home} DNB` : `${match.away} DNB`;
      return recommendedMarket(match, 'dnb', top.pick, label, 'DNB', dnbOdds);
    }
  }
  if (scoringPick && top.market === 'btts' && top.pick === 'yes') {
    const ngOdds = Number(match.odds?.bttsNo);
    if (Number.isFinite(ngOdds) && ngOdds <= 2.2) {
      return recommendedMarket(match, 'btts', 'no', 'BTTS No', 'NG', ngOdds);
    }
  }
  return null;
}

function recommendedMarket(match, market, pick, label, shortLabel, odds) {
  return {
    market,
    pick,
    label,
    shortLabel,
    odds,
    booking: bookingSelection(match, market, pick),
  };
}

function dcFromRecommended(match, recommended) {
  return {
    market: 'dc',
    pick: recommended.pick,
    selection: recommended.pick === 'dc1x' ? '1X' : 'X2',
    label: recommended.label,
    odds: recommended.odds,
    fair: null,
    reason: 'Squad verdict downgraded the fragile 1X2 pick to Double Chance',
    booking: recommended.booking || bookingSelection(match, 'dc', recommended.pick),
  };
}

function backedSide(match, top) {
  if (!top?.market || !top?.pick) return null;
  if (top.market === '1x2' || top.market === 'dnb' || top.market === 'ht1x2') {
    if (top.pick === 'home') return 'home';
    if (top.pick === 'away') return 'away';
    return 'draw';
  }
  if (top.market === 'dc' || top.market === 'htdc') {
    if (top.pick === 'dc1x' || top.pick === 'home') return 'home';
    if (top.pick === 'dcX2' || top.pick === 'away') return 'away';
    return 'draw';
  }
  if (top.market === 'homeOu05' || top.market === 'homeOu15') return 'home';
  if (top.market === 'awayOu05' || top.market === 'awayOu15') return 'away';
  const homeOdds = Number(match?.odds?.homeWin);
  const awayOdds = Number(match?.odds?.awayWin);
  if (Number.isFinite(homeOdds) && Number.isFinite(awayOdds)) return homeOdds <= awayOdds ? 'home' : 'away';
  return 'home';
}

function isScoringPick(top, backed) {
  if (!top?.market || !top?.pick) return false;
  if (top.market === 'btts' && top.pick === 'yes') return true;
  if ((top.market === 'ou15' || top.market === 'ou25' || top.market === 'ou35') && String(top.pick).startsWith('over')) return true;
  if ((top.market === 'homeOu05' || top.market === 'homeOu15') && String(top.pick).startsWith('over') && backed !== 'away') return true;
  if ((top.market === 'awayOu05' || top.market === 'awayOu15') && String(top.pick).startsWith('over')) return true;
  if (GOALS_OVER_MARKETS.has(top.market) && String(top.pick).includes('over')) return true;
  return false;
}

function isDefensivePick(top) {
  if (!top?.market || !top?.pick) return false;
  if (top.market === 'btts' && top.pick === 'no') return true;
  if ((top.market === 'ou15' || top.market === 'ou25' || top.market === 'ou35') && String(top.pick).startsWith('under')) return true;
  return false;
}

function severeSideNeed(top, backed) {
  return Boolean(backed) && (top.market === '1x2' || top.market === 'dnb' || isScoringPick(top, backed));
}

function isHeavyRotation(news) {
  const rotation = news?.rotation;
  if (!rotation || !rotation.core) return false;
  const keep = rotation.core ? rotation.kept / rotation.core : 1;
  return rotation.rested >= 4 || keep <= HEAVY_ROTATION_KEEP;
}

function isFullStrength(news) {
  const rotation = news?.rotation;
  if (rotation?.core) return rotation.kept / rotation.core >= FULL_STRENGTH_KEEP && !hasInjuryCrisis(news);
  if (news?.xiStatus === 'confirmed' || news?.xiStatus === 'predicted') {
    return !hasInjuryCrisis(news) && countAbsences(news) <= 1;
  }
  return false;
}

function hasInjuryCrisis(news) {
  return (news?.missingDefenders || 0) >= 2;
}

function hasAttackCrisis(news) {
  return Boolean(news?.topScorerOut) || (news?.missingAttackers || 0) >= 2;
}

function countAbsences(news) {
  return (news?.out?.length || 0) + (news?.suspended?.length || 0);
}

function absenceBadge(news) {
  const out = news?.out?.length || 0;
  const sus = news?.suspended?.length || 0;
  if (out || sus) return `Key Absences: ${out} OUT, ${sus} SUS`;
  if (news?.missingDefenders) return `${news.missingDefenders} Key Out`;
  return 'Key Absences';
}

function rotationBadge(news, fallback) {
  if (news?.rotation?.core) return `${fallback} (${news.rotation.kept}/${news.rotation.core} regulars)`;
  return fallback;
}

function squadDetailLine(match, homeNews, awayNews, homeForm, awayForm) {
  const bits = [];
  const missing = [...named(homeNews), ...named(awayNews)].slice(0, 4);
  if (missing.length) bits.push(`Out: ${missing.join(', ')}`);
  const rotation = homeNews.rotation?.core ? homeNews : awayNews.rotation?.core ? awayNews : null;
  if (rotation?.rotation?.core) bits.push(`${rotation.rotation.kept}/${rotation.rotation.core} regulars kept`);
  return bits.join(' · ') || null;
}

function named(news) {
  return [...(news?.out || []), ...(news?.suspended || [])].map((row) => row.name).filter(Boolean);
}

function formMatchLine(homeForm, awayForm) {
  const home = formDnaLabel(homeForm);
  const away = formDnaLabel(awayForm);
  if (!home && !away) return null;
  return `${home || 'Form —'} vs ${away || 'Form —'}`;
}

function adjustedConfidence(top, delta) {
  const base = Math.round((top?.agreement || 0) * 100);
  return Math.max(1, Math.min(99, base + (delta || 0)));
}

function emptyNews() {
  return {
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    xiStatus: null,
    xi: [],
    rotation: null,
  };
}

function emptyVerdict() {
  return {
    available: false,
    verdict: null,
    badge: null,
    detail: null,
    flags: [],
    reasons: [],
    confidenceDelta: 0,
    adjustedConfidence: null,
    oddsBand: null,
    recommended: null,
    trapAlert: false,
    trapReason: null,
    excludeFromLocks: false,
    excludeFromSlips: false,
    formLine: null,
  };
}

function pct(rate) {
  return rate == null ? '—' : `${Math.round(rate * 100)}%`;
}

export { formDnaLabel };
