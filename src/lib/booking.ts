import type { BookedFeed, BookVariantId } from '../types';
import type { SlipLeg } from '../slip';
import { isSrlMatch } from '../../scripts/lib/srl';

export function resolveBookedFeed(feed: BookedFeed | null | undefined, variant: BookVariantId = 'market') {
  if (!feed) return null;
  return feed.variants?.[variant] || feed;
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

export function sportyShareUrl(code: string) {
  return `https://www.sportybet.com/gh/?shareCode=${encodeURIComponent(code)}`;
}

function bookingEndpoint() {
  const proxy = String(import.meta.env.VITE_SPORTYBET_PROXY_URL || '').replace(/\/$/, '');
  return proxy ? `${proxy}/api/gh/orders/share` : 'https://www.sportybet.com/api/gh/orders/share';
}

export async function bookSportyBet(legs: SlipLeg[]) {
  const clean = legs.filter((leg) => !isSrlMatch(leg));
  if (clean.length !== legs.length) throw new Error('Simulated Reality League picks cannot be booked.');
  const selections = clean
    .map((leg) => leg.booking)
    .filter((row): row is NonNullable<SlipLeg['booking']> => Boolean(row?.eventId && row.marketId && row.outcomeId))
    .map((row) => ({
      eventId: row.eventId,
      marketId: String(row.marketId),
      specifier: row.specifier ?? null,
      outcomeId: String(row.outcomeId),
    }));
  if (!selections.length) throw new Error('These picks have no SportyBet selection ids yet.');

  const endpoints = [bookingEndpoint()];
  if (endpoints[0] !== 'https://www.sportybet.com/api/gh/orders/share') {
    endpoints.push('https://www.sportybet.com/api/gh/orders/share');
  }

  let lastError: Error | null = null;
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ selections }),
      });
      const payload = await response.json();
      const code = payload?.data?.shareCode;
      if (!code) throw new Error(payload?.message || payload?.error || 'SportyBet booking returned no share code');
      return {
        code: String(code),
        loadUrl: sportyShareUrl(String(code)),
      };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('SportyBet booking is unavailable from this browser.');
    }
  }
  throw lastError || new Error('SportyBet booking is unavailable from this browser.');
}
