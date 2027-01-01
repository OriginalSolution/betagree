import type { BookedFeed, BookVariantId } from '../types';
import type { SlipLeg } from '../slip';
import {
  bookSportyBet,
  bookingEndpoint,
  bookingFailureMessage,
  customSlipSelections,
  parseSharePayload,
  resolveBookingProxyUrl,
  sportyShareUrl,
  BOOKING_TIMEOUT_MS,
  BOOKING_WAKE_MESSAGE,
  DEFAULT_SPORTYBET_SHARE_URL,
  MAX_CUSTOM_SLIP_LEGS,
} from '../../scripts/lib/custom-booking';

export {
  bookSportyBet,
  bookingEndpoint,
  bookingFailureMessage,
  customSlipSelections,
  parseSharePayload,
  resolveBookingProxyUrl,
  sportyShareUrl,
  BOOKING_TIMEOUT_MS,
  BOOKING_WAKE_MESSAGE,
  DEFAULT_SPORTYBET_SHARE_URL,
  MAX_CUSTOM_SLIP_LEGS,
};

export function resolveBookedFeed(feed: BookedFeed | null | undefined, variant: BookVariantId = 'market') {
  if (!feed) return null;
  return feed.variants?.[variant] || feed;
}

export { resolveScopedBookedFeed } from '../../scripts/lib/day-scope';

export async function bookSportyBetChunks(legs: SlipLeg[]) {
  const chunks: SlipLeg[][] = [];
  for (let i = 0; i < legs.length; i += MAX_CUSTOM_SLIP_LEGS) chunks.push(legs.slice(i, i + MAX_CUSTOM_SLIP_LEGS));
  const booked = [];
  for (const chunk of chunks) booked.push(await bookSportyBet(chunk));
  return booked;
}

export function bookedOddsRange(feed?: BookedFeed | null) {
  if (feed?.oddsMin != null && feed?.oddsMax != null) return `${feed.oddsMin.toFixed(2)}–${feed.oddsMax.toFixed(2)}`;
  const odds = (feed?.legs || []).map((leg) => Number(leg.odds)).filter((value) => Number.isFinite(value) && value > 1);
  if (!odds.length) return null;
  return `${Math.min(...odds).toFixed(2)}–${Math.max(...odds).toFixed(2)}`;
}

function selectionKey(row: { eventId?: unknown; marketId?: unknown; outcomeId?: unknown; specifier?: unknown }) {
  return [row.eventId, row.marketId, row.outcomeId, row.specifier ?? ''].join('|');
}

export type BookedMatch = {
  feed: BookedFeed;
  hits: number;
  total: number;
  exact: boolean;
};

export function matchBookedCode(booked: Record<string, BookedFeed> | undefined, legs: SlipLeg[]): BookedFeed | null {
  return closestBookedCode(booked, legs)?.feed || null;
}

export function closestBookedCode(booked: Record<string, BookedFeed> | undefined, legs: SlipLeg[]): BookedMatch | null {
  if (!booked || !legs.length) return null;
  const wanted = new Set(legs.map((leg) => leg.booking && selectionKey(leg.booking)).filter(Boolean) as string[]);
  if (!wanted.size) return null;
  const feeds: BookedFeed[] = [];
  for (const feed of Object.values(booked)) {
    feeds.push(feed);
    if (feed.variants) feeds.push(...Object.values(feed.variants).filter(Boolean) as BookedFeed[]);
  }
  let best: BookedMatch | null = null;
  for (const feed of feeds) {
    if (!feed?.code) continue;
    const keys = new Set((feed.legs || []).map((leg) => selectionKey(leg as Record<string, unknown>)));
    const hits = [...wanted].filter((key) => keys.has(key)).length;
    if (!hits) continue;
    const candidate = { feed, hits, total: wanted.size, exact: hits === wanted.size };
    if (candidate.exact) return candidate;
    if (!best || hits > best.hits) best = candidate;
  }
  return best;
}
