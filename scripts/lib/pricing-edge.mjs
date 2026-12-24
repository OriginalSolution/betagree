import { sharpenMatch } from './consensus.mjs';
import { fixtureSimilarity } from './normalize.mjs';
import { applyVigGate } from './odds.mjs';
import { isSrlMatch } from './srl.mjs';

const FRAGILE_SIDE = new Set(['1', 'X', '2', '1X', 'X2', '12']);
const CUP_PIVOT_RULE = 'RULE_CUP_ROTATION_GOALS';

export function gmtDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function splitMatchName(match) {
  const text = String(match || '').replace(/\s+vs\.?\s+/i, ' v ');
  const parts = text.split(/\s+v\s+/i);
  if (parts.length < 2) return { home: text.trim(), away: '' };
  return { home: parts[0].trim(), away: parts.slice(1).join(' v ').trim() };
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function vigFromDetails(details) {
  for (const line of asArray(details)) {
    const hit = String(line).match(/1X2 vig\s+([0-9]+(?:\.[0-9]+)?)%/i);
    if (hit) return Number(hit[1]);
  }
  return null;
}

export function normalizeLeg(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const names = splitMatchName(raw.match);
  const eventId = raw.eventId || raw.event_id || raw.sporty?.eventId || raw.sporty?.event_id || null;
  const selection = String(raw.selection || '').trim();
  if (!eventId && !names.home) return null;
  return {
    eventId,
    kickoffGmt: raw.kickoffGmt || raw.kickoff_gmt || null,
    kickoff: raw.kickoff || null,
    home: raw.home || names.home,
    away: raw.away || names.away,
    match: raw.match || `${raw.home || names.home} v ${raw.away || names.away}`,
    league: raw.league || '',
    cup: Boolean(raw.cup),
    selection,
    selectionLabel: raw.selectionLabel || raw.selection_label || selection,
    odds: num(raw.odds),
    fairImpliedProb: num(raw.fairImpliedProb ?? raw.fair_implied_prob),
    vig1x2Pct: num(raw.vig1x2Pct ?? raw.vig_1x2_pct) ?? vigFromDetails(raw.details),
    rules: asArray(raw.rules),
    tags: asArray(raw.tags),
    details: asArray(raw.details),
    tier: raw.tier || null,
    status: raw.status || 'PENDING_TEAM_NEWS',
    vetoReasons: asArray(raw.vetoReasons || raw.veto_reasons),
    boosters: asArray(raw.boosters),
    teamNewsNotes: raw.teamNewsNotes || raw.team_news_notes || null,
    sporty: raw.sporty || null,
    result: raw.result || null,
    score: raw.score || null,
  };
}

export function normalizePivot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pivotLeg = normalizeLeg(raw.pivot || raw);
  const names = splitMatchName(raw.match || pivotLeg?.match);
  return {
    eventId: raw.eventId || raw.event_id || pivotLeg?.eventId || null,
    match: raw.match || pivotLeg?.match || '',
    home: raw.home || pivotLeg?.home || names.home,
    away: raw.away || pivotLeg?.away || names.away,
    kickoffGmt: raw.kickoffGmt || raw.kickoff_gmt || pivotLeg?.kickoffGmt || null,
    triggerFlags: asArray(raw.triggerFlags || raw.trigger_flags),
    vetoedOnMatch: asArray(raw.vetoedOnMatch || raw.vetoed_on_match),
    selection: pivotLeg?.selection || raw.selection || null,
    selectionLabel: pivotLeg?.selectionLabel || raw.selectionLabel || raw.selection_label || null,
    odds: pivotLeg?.odds ?? num(raw.odds),
    fairImpliedProb: pivotLeg?.fairImpliedProb ?? num(raw.fairImpliedProb ?? raw.fair_implied_prob),
    vig1x2Pct: pivotLeg?.vig1x2Pct ?? num(raw.vig1x2Pct ?? raw.vig_1x2_pct),
    tier: pivotLeg?.tier || raw.tier || null,
    details: pivotLeg?.details?.length ? pivotLeg.details : asArray(raw.details),
    note: raw.note || null,
    status: pivotLeg?.status || raw.status || 'APPROVED',
  };
}

export function normalizePricingEdgeFeed(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const legs = asArray(raw.legs).map(normalizeLeg).filter((leg) => leg && !isSrlMatch(leg));
  const extraVetoed = asArray(raw.vetoed).map(normalizeLeg).filter((leg) => leg && !isSrlMatch(leg));
  const seen = new Set(legs.map((leg) => `${leg.eventId}|${leg.selection}|${leg.status}`));
  for (const leg of extraVetoed) {
    const key = `${leg.eventId}|${leg.selection}|${leg.status}`;
    if (!seen.has(key)) {
      legs.push(leg);
      seen.add(key);
    }
  }
  const pivots = asArray(raw.pivots || raw.cup_rotation_pivots).map(normalizePivot).filter((pivot) => pivot && !isSrlMatch(pivot));
  const slipLegs = asArray(raw.slip?.legs || raw.approved_slip?.legs).map(normalizeLeg).filter((leg) => leg && !isSrlMatch(leg));
  const approved = legs.filter((leg) => leg.status === 'APPROVED');
  const pending = legs.filter((leg) => leg.status === 'PENDING_TEAM_NEWS');
  const vetoed = legs.filter((leg) => leg.status === 'VETOED');
  const nLegs = raw.slip?.nLegs ?? raw.slip?.n_legs ?? raw.approved_slip?.n_legs ?? approved.length;
  const totalOdds = num(raw.slip?.totalOdds ?? raw.slip?.total_odds ?? raw.approved_slip?.total_odds);
  const stage = raw.stage || (pending.length && !approved.length && !vetoed.length ? 'STAGE_1' : 'STAGE_2');
  const pendingTeamNews = Boolean(
    raw.pendingTeamNews
    ?? raw.pending_team_news
    ?? (stage === 'STAGE_1' || pending.length > 0 || legs.some((leg) => leg.status === 'PENDING_TEAM_NEWS')),
  );
  return {
    schema: raw.schema || 'betagree.pricing-edge.v1',
    model: raw.model || 'pricing_edge_v1.2',
    date: raw.date || raw.date_gmt || null,
    publishedAt: raw.publishedAt || raw.published_at || null,
    stage,
    status: raw.status || (approved.length ? 'APPROVED' : pendingTeamNews ? 'PENDING_TEAM_NEWS' : 'EMPTY'),
    source: raw.source || raw.dossier || null,
    shareCode: raw.shareCode || raw.share_code || raw.booking?.shareCode || null,
    link: raw.link || raw.booking?.link || (raw.shareCode || raw.share_code
      ? `https://www.sportybet.com/gh/?shareCode=${raw.shareCode || raw.share_code}`
      : null),
    pendingTeamNews,
    slip: {
      nLegs: Number(nLegs) || approved.length,
      totalOdds,
      legs: slipLegs.length ? slipLegs : approved,
    },
    legs,
    approved,
    pending,
    vetoed,
    pivots,
  };
}

export function feedNotice(feed, today = gmtDate()) {
  if (!feed) return 'BetEX Picks feed is missing. The daily 8:30 AM GMT routine has not published public/data/pricing-edge.json yet.';
  if (feed.date && feed.date !== today) {
    return `BetEX Picks feed is stale (${feed.date}). Waiting for today's ${today} publish.`;
  }
  if (feed.stage === 'STAGE_1' || (feed.pendingTeamNews && feed.status === 'PENDING_TEAM_NEWS')) {
    return 'BetEX Picks is still Stage 1 — PENDING_TEAM_NEWS. Approved legs appear after the team-news veto gate.';
  }
  if (feed.pendingTeamNews) {
    return 'Some BetEX Picks legs are still PENDING_TEAM_NEWS and are not on the approved slip.';
  }
  return null;
}

export function feedIsCurrent(feed, today = gmtDate()) {
  return Boolean(feed && feed.date === today);
}

function kickoffHourMinute(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}

function namesMatch(match, leg) {
  if (!match?.home || !match?.away || !leg?.home || !leg?.away) return false;
  const similarity = fixtureSimilarity(match.home, match.away, leg.home, leg.away);
  return !similarity.swapped && similarity.score >= 0.74;
}

function kickoffClose(match, leg) {
  if (leg.kickoff && match.kickoff) {
    const delta = Math.abs(Date.parse(match.kickoff) - Date.parse(leg.kickoff));
    return Number.isFinite(delta) && delta <= 2 * 36e5;
  }
  if (leg.kickoffGmt && match.kickoff) {
    return kickoffHourMinute(match.kickoff) === String(leg.kickoffGmt).slice(0, 5);
  }
  return true;
}

export function findMatchForLeg(matches, leg) {
  if (!leg) return null;
  if (leg.eventId) {
    const byId = (matches || []).find((match) => match.id === leg.eventId);
    if (byId) return byId;
  }
  return (matches || []).find((match) => namesMatch(match, leg) && kickoffClose(match, leg)) || null;
}

export function consensusSelection(top) {
  if (!top?.market || !top?.pick) return null;
  if (top.market === '1x2') return { home: '1', draw: 'X', away: '2' }[top.pick] || null;
  if (top.market === 'ou25') return { over: 'O2.5', under: 'U2.5' }[top.pick] || null;
  if (top.market === 'btts') return { yes: 'GG', no: 'NG' }[top.pick] || null;
  return null;
}

export function selectionsAgree(consensusSel, edgeSel) {
  if (!consensusSel || !edgeSel) return false;
  if (consensusSel === edgeSel) return true;
  if (consensusSel === '1' && (edgeSel === '1X' || edgeSel === '12')) return true;
  if (consensusSel === '2' && (edgeSel === 'X2' || edgeSel === '12')) return true;
  if (consensusSel === 'X' && (edgeSel === '1X' || edgeSel === 'X2')) return true;
  return false;
}

export function selectionsOppose(consensusSel, edgeSel) {
  if (!consensusSel || !edgeSel) return false;
  if (selectionsAgree(consensusSel, edgeSel)) return false;
  const side = new Set(['1', 'X', '2', '1X', 'X2', '12']);
  if (side.has(consensusSel) && side.has(edgeSel)) return true;
  if ((consensusSel === 'O2.5' && edgeSel === 'U2.5') || (consensusSel === 'U2.5' && edgeSel === 'O2.5')) return true;
  if ((consensusSel === 'GG' && edgeSel === 'NG') || (consensusSel === 'NG' && edgeSel === 'GG')) return true;
  return false;
}

export function isFragileConsensusPick(top) {
  const sel = consensusSelection(top);
  if (!sel) return false;
  return FRAGILE_SIDE.has(sel) || sel === 'U2.5';
}

function legsForMatch(feed, match) {
  const legs = [];
  for (const leg of feed?.legs || []) {
    if (leg.eventId && match.id === leg.eventId) {
      legs.push(leg);
      continue;
    }
    if (namesMatch(match, leg) && kickoffClose(match, leg)) legs.push(leg);
  }
  return legs;
}

function pivotForMatch(feed, match) {
  for (const pivot of feed?.pivots || []) {
    if (pivot.eventId && match.id === pivot.eventId) return pivot;
    if (namesMatch(match, pivot) && kickoffClose(match, pivot)) return pivot;
  }
  const tagged = (feed?.legs || []).find((leg) => (
    (leg.eventId === match.id || (namesMatch(match, leg) && kickoffClose(match, leg)))
    && (leg.rules?.includes(CUP_PIVOT_RULE) || leg.tags?.includes(CUP_PIVOT_RULE))
    && leg.status === 'APPROVED'
  ));
  return tagged ? normalizePivot({ ...tagged, pivot: tagged }) : null;
}

function vetoedConsensusLeg(legs, consensusSel) {
  return (legs || []).find((leg) => leg.status === 'VETOED' && (
    leg.selection === consensusSel || selectionsAgree(consensusSel, leg.selection)
  )) || null;
}

function approvedLegs(legs) {
  return (legs || []).filter((leg) => leg.status === 'APPROVED');
}

export function classifyPricingEdge(match, feed) {
  const empty = {
    joined: false,
    signal: null,
    flags: { confirmed: false, counter: false, vetoed: false, cupRotation: false, pending: false, betKings: false },
    note: null,
    legs: [],
    approved: [],
    vetoed: [],
    pending: [],
    pivot: null,
    excludeFromLocks: Boolean(match?.highVig),
    excludeFromSlips: Boolean(match?.highVig),
  };
  if (!feed || !match) return empty;

  const legs = legsForMatch(feed, match);
  const pivot = pivotForMatch(feed, match);
  if (!legs.length && !pivot) return empty;

  const consensusSel = consensusSelection(match.top);
  const approved = approvedLegs(legs);
  const vetoed = legs.filter((leg) => leg.status === 'VETOED');
  const pending = legs.filter((leg) => leg.status === 'PENDING_TEAM_NEWS');
  const vetoHit = vetoedConsensusLeg(legs, consensusSel);
  const cupRotation = Boolean(pivot) || approved.some((leg) => leg.rules?.includes(CUP_PIVOT_RULE) || leg.tags?.includes(CUP_PIVOT_RULE));
  const confirming = approved.find((leg) => selectionsAgree(consensusSel, leg.selection)) || null;
  const opposing = approved.find((leg) => selectionsOppose(consensusSel, leg.selection)) || null;
  const pendingHit = pending.find((leg) => selectionsAgree(consensusSel, leg.selection) || leg.selection === consensusSel) || pending[0] || null;

  const flags = {
    confirmed: Boolean(confirming) && !vetoHit,
    counter: Boolean(opposing) && !confirming && !vetoHit,
    vetoed: Boolean(vetoHit),
    cupRotation,
    pending: Boolean(pendingHit) && !confirming && !vetoHit,
    betKings: false,
  };

  let signal = null;
  if (flags.cupRotation && isFragileConsensusPick(match.top)) signal = 'cup_rotation';
  else if (flags.vetoed) signal = 'vetoed';
  else if (flags.counter) signal = 'counter';
  else if (flags.cupRotation) signal = 'cup_rotation';
  else if (flags.confirmed) signal = 'confirmed';
  else if (flags.pending) signal = 'pending';

  const excludeFragileCup = flags.cupRotation && isFragileConsensusPick(match.top);
  const excludeFromLocks = Boolean(match.highVig) || flags.vetoed || excludeFragileCup;
  const excludeFromSlips = excludeFromLocks || flags.counter;

  flags.betKings = Boolean(
    flags.confirmed
    && !match.highVig
    && !flags.vetoed
    && !excludeFragileCup
    && (match.top?.sources || 0) >= 2,
  );

  const focus = confirming || opposing || vetoHit || pivot || pendingHit || approved[0] || legs[0];
  const note = pricingEdgeNote({ flags, confirming, opposing, vetoHit, pivot, pendingHit, focus });

  return {
    joined: true,
    signal,
    flags,
    note,
    legs,
    approved,
    vetoed,
    pending,
    pivot,
    confirming,
    opposing,
    vetoHit,
    excludeFromLocks,
    excludeFromSlips,
  };
}

function pricingEdgeNote({ flags, confirming, opposing, vetoHit, pivot, pendingHit, focus }) {
  if (flags.cupRotation && pivot) {
    const label = pivot.selectionLabel || pivot.selection;
    const odds = pivot.odds != null ? ` @ ${Number(pivot.odds).toFixed(2)}` : '';
    return `Cup Rotation → Goals: ${label}${odds}`;
  }
  if (flags.vetoed && vetoHit) {
    const reason = vetoHit.vetoReasons?.[0] || 'Stage 2 team-news veto';
    return `Vetoed / Trap: ${vetoHit.selectionLabel || vetoHit.selection} — ${reason}`;
  }
  if (flags.counter && opposing) {
    const odds = opposing.odds != null ? ` @ ${Number(opposing.odds).toFixed(2)}` : '';
    return `BetEX Picks ${opposing.selectionLabel || opposing.selection}${odds}`;
  }
  if (flags.confirmed && confirming) {
    const odds = confirming.odds != null ? ` @ ${Number(confirming.odds).toFixed(2)}` : '';
    return `BetEX Picks agrees: ${confirming.selectionLabel || confirming.selection}${odds}`;
  }
  if (flags.pending && pendingHit) {
    return `BetEX Picks pending team news: ${pendingHit.selectionLabel || pendingHit.selection}`;
  }
  if (focus) return `BetEX Picks: ${focus.selectionLabel || focus.selection}`;
  return null;
}

export function applyPricingEdge(matches, feed, { today = gmtDate(), requireCurrent = true } = {}) {
  const current = !requireCurrent || feedIsCurrent(feed, today);
  return (matches || []).map((match) => {
    const gated = sharpenMatch(match.vig1x2Pct == null ? applyVigGate(match) : match);
    const pricingEdge = current ? classifyPricingEdge(gated, feed) : classifyPricingEdge(gated, null);
    return {
      ...gated,
      pricingEdge,
      excludeFromLocks: Boolean(gated.highVig) || Boolean(pricingEdge.excludeFromLocks) || Boolean(gated.excludeFromLocks) || Boolean(gated.squadVerdict?.excludeFromLocks) || gated.marketInvestigation?.verdict === 'trap',
      excludeFromSlips: Boolean(gated.highVig) || Boolean(pricingEdge.excludeFromSlips) || Boolean(gated.excludeFromSlips) || Boolean(gated.squadVerdict?.excludeFromSlips) || gated.marketInvestigation?.verdict === 'trap',
      betKings: Boolean(pricingEdge.flags?.betKings),
    };
  });
}

export function betKingsMatches(matches) {
  return (matches || []).filter((match) => match.betKings || match.pricingEdge?.flags?.betKings);
}

export { CUP_PIVOT_RULE, FRAGILE_SIDE };
