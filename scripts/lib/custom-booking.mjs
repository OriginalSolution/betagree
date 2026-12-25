import { isSrlMatch } from './srl.mjs';
import { isNgPick } from './avoid-ng.mjs';
import { allowsDisplayedPick, MAX_ODDS_CAP } from './standing-rules.mjs';

export const DEFAULT_SPORTYBET_SHARE_URL = 'https://p2u-relay-c0mn.onrender.com/sportybet/share';
export const BOOKING_TIMEOUT_MS = 25_000;
export const MAX_CUSTOM_SLIP_LEGS = 50;
export const BOOKING_WAKE_MESSAGE = 'Live booking server is waking up — try tapping again in a few seconds, or use the closest pre-booked code below.';

export function sportyShareUrl(code) {
  return `https://www.sportybet.com/gh/?shareCode=${encodeURIComponent(code)}`;
}

export function resolveBookingProxyUrl(explicit) {
  const value = String(explicit ?? '').trim();
  return value || DEFAULT_SPORTYBET_SHARE_URL;
}

export function bookingEndpoint(proxyUrl = resolveBookingProxyUrl(readProxyEnv())) {
  const proxy = String(proxyUrl || '').trim().replace(/\/$/, '');
  if (!proxy) return DEFAULT_SPORTYBET_SHARE_URL;
  if (/\/sportybet\/share$/i.test(proxy) || /\/orders\/share$/i.test(proxy)) return proxy;
  return `${proxy}/api/gh/orders/share`;
}

function readProxyEnv() {
  try {
    return import.meta.env?.VITE_SPORTYBET_PROXY_URL;
  } catch {
    return '';
  }
}

export const CUSTOM_BOOKING_KICKOFF_BUFFER_MS = 5 * 60 * 1000;

export function customSlipSelections(legs, { now = Date.now(), bufferMs = CUSTOM_BOOKING_KICKOFF_BUFFER_MS } = {}) {
  const rows = Array.isArray(legs) ? legs : [];
  const clean = rows.filter((leg) => !isSrlMatch(leg));
  if (clean.length !== rows.length) throw new Error('Simulated Reality League picks cannot be booked.');
  if (clean.some((leg) => isNgPick(leg) || isNgPick({ market: leg.market, pick: leg.pick, label: leg.label || leg.marketLabel }))) {
    throw new Error('BTTS No / NG picks cannot be booked.');
  }
  if (clean.some((leg) => !allowsDisplayedPick({ ...leg, sportyOdds: leg.odds, pick: leg.pick || leg.label }))) {
    throw new Error(`Picks above ${MAX_ODDS_CAP} need a documented >1.42 Exception with consensus and Form/xG/FTS reasons.`);
  }
  const live = clean.filter((leg) => {
    const kickoff = Date.parse(leg.kickoff || '');
    return !Number.isFinite(kickoff) || kickoff > now + bufferMs;
  });
  const selections = live
    .map((leg) => leg.booking)
    .filter((row) => Boolean(row?.eventId && row.marketId && row.outcomeId))
    .map((row) => ({
      eventId: row.eventId,
      marketId: String(row.marketId),
      specifier: row.specifier ?? null,
      outcomeId: String(row.outcomeId),
    }));
  if (!selections.length) throw new Error('These picks have no SportyBet selection ids yet.');
  if (selections.length > MAX_CUSTOM_SLIP_LEGS) {
    throw new Error(`SportyBet slips can include at most ${MAX_CUSTOM_SLIP_LEGS} legs.`);
  }
  return selections;
}

export function parseSharePayload(payload) {
  const row = payload && typeof payload === 'object' ? payload : {};
  const nested = row.data && typeof row.data === 'object' ? row.data : {};
  const code = [row.shareCode, row.code, nested.shareCode, nested.code]
    .map((value) => (value == null ? '' : String(value).trim()))
    .find(Boolean);
  if (!code) return null;
  const loadUrl = [row.loadUrl, nested.loadUrl, nested.shareURL]
    .map((value) => (value == null ? '' : String(value).trim()))
    .find(Boolean) || sportyShareUrl(code);
  return { code, loadUrl: loadUrl.includes('shareCode=') ? loadUrl : sportyShareUrl(code) };
}

export function bookingFailureMessage(error) {
  const message = error instanceof Error ? error.message : String(error || '');
  if (/Simulated Reality|BTTS No|NG picks|1\.42|at most \d+ legs|no SportyBet selection/i.test(message)) return message;
  if (!message || /failed to fetch|network|timeout|aborted|abort|load failed|waking|cors|502|503|504|not found|unexpected token|json|unavailable/i.test(message)) {
    return BOOKING_WAKE_MESSAGE;
  }
  return /[.!?]$/.test(message) ? message : `${message}.`;
}

export async function bookSportyBet(legs) {
  const selections = customSlipSelections(legs);
  const endpoint = bookingEndpoint();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BOOKING_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ country: 'gh', selections }),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(BOOKING_WAKE_MESSAGE);
    }
    const parsed = parseSharePayload(payload);
    if (!response.ok || !parsed) {
      const row = payload && typeof payload === 'object' ? payload : {};
      throw new Error(String(row.message || row.error || BOOKING_WAKE_MESSAGE));
    }
    return parsed;
  } catch (error) {
    throw new Error(bookingFailureMessage(error));
  } finally {
    clearTimeout(timer);
  }
}
