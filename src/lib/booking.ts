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

export function matchBookedCode(booked: Record<string, BookedFeed> | undefined, legs: SlipLeg[]) {
  if (!booked || !legs.length) return null;
  const wanted = new Set(legs.map((leg) => leg.booking && selectionKey(leg.booking)).filter(Boolean) as string[]);
  if (!wanted.size) return null;
  const feeds: BookedFeed[] = [];
  for (const feed of Object.values(booked)) {
    feeds.push(feed);
    if (feed.variants) feeds.push(...Object.values(feed.variants).filter(Boolean) as BookedFeed[]);
  }
  let best: { feed: BookedFeed; hits: number } | null = null;
  for (const feed of feeds) {
    if (!feed?.code) continue;
    const keys = new Set((feed.legs || []).map((leg) => selectionKey(leg as Record<string, unknown>)));
    const hits = [...wanted].filter((key) => keys.has(key)).length;
    if (hits === wanted.size) return feed;
    if (hits && (!best || hits > best.hits)) best = { feed, hits };
  }
  return best && best.hits >= Math.min(wanted.size, 2) ? best.feed : null;
}

export async function bookSportyBet(legs: SlipLeg[]) {
  const selections = legs
    .filter((leg) => !isSrlMatch(leg))
    .map((leg) => leg.booking)
    .filter((row): row is NonNullable<SlipLeg['booking']> => Boolean(row?.eventId && row.marketId && row.outcomeId))
    .map((row) => ({
      eventId: row.eventId,
      marketId: String(row.marketId),
      specifier: row.specifier ?? null,
      outcomeId: String(row.outcomeId),
    }));
  if (!selections.length) throw new Error('These picks have no SportyBet selection ids yet.');
  const response = await fetch('https://www.sportybet.com/api/gh/orders/share', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ selections }),
  });
  const payload = await response.json();
  const code = payload?.data?.shareCode;
  if (!code) throw new Error(payload?.message || 'SportyBet booking returned no share code');
  return {
    code: String(code),
    loadUrl: `https://www.sportybet.com/gh/?shareCode=${code}`,
  };
}
