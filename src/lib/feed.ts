import { hydrateConsensusFeed } from '../../scripts/lib/hydrate-feed';
import type { ConsensusFeed, TrackRecordFeed } from '../types';

export const FEED_TIMEOUT_MS = 12_000;

export async function fetchJson<T>(url: string, timeoutMs = FEED_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(`Timed out loading ${url}`);
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadConsensusFeed(): Promise<ConsensusFeed> {
  const data = await fetchJson<ConsensusFeed>('/data/consensus.json');
  if (!Array.isArray(data.matches) || !data.matches.length) throw new Error('Consensus feed is empty');
  return hydrateConsensusFeed(data) as ConsensusFeed;
}

export async function loadConsensusExtras(): Promise<{
  detail: unknown;
  markets: unknown;
  bookedFeeds: unknown;
}> {
  const [detail, markets, bookedFeeds] = await Promise.all([
    fetchJson('/data/consensus-detail.json').catch(() => null),
    fetchJson('/data/consensus-markets.json').catch(() => null),
    fetchJson('/data/booked-feeds.json').catch(() => null),
  ]);
  return { detail, markets, bookedFeeds };
}

export function mergeConsensusExtras(
  feed: ConsensusFeed,
  extras: { detail?: unknown; markets?: unknown; bookedFeeds?: unknown },
): ConsensusFeed {
  return hydrateConsensusFeed(feed, extras) as ConsensusFeed;
}

export async function loadTrackRecord(): Promise<TrackRecordFeed> {
  const data = await fetchJson<TrackRecordFeed>('/data/track-record.json');
  if (!data || !Array.isArray(data.settled)) throw new Error('Track Record feed is empty');
  return data;
}
