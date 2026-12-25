import { hydrateConsensusFeed } from '../../scripts/lib/hydrate-feed';
import type { ConsensusFeed, TrackRecordFeed } from '../types';

export const FEED_TIMEOUT_MS = 35_000;
export const FEED_RETRY_COUNT = 1;
export const CONSENSUS_BOOT_URL = '/data/consensus-boot.json';
export const CONSENSUS_FULL_URL = '/data/consensus.json';

type FetchJsonOptions = {
  timeoutMs?: number;
  retries?: number;
  cache?: RequestCache;
};

export async function fetchJson<T>(url: string, timeoutMs = FEED_TIMEOUT_MS, options: FetchJsonOptions = {}): Promise<T> {
  const retries = options.retries ?? FEED_RETRY_COUNT;
  const cache = options.cache ?? 'default';
  const budget = options.timeoutMs ?? timeoutMs;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetchJsonOnce<T>(url, budget, cache);
    } catch (error) {
      lastError = error;
      if (attempt >= retries || !isRetryableFeedError(error)) break;
    }
  }
  const cached = await readCachedJson<T>(url);
  if (cached != null) return cached;
  throw lastError instanceof Error ? lastError : new Error(`Failed to load ${url}`);
}

async function fetchJsonOnce<T>(url: string, timeoutMs: number, cache: RequestCache): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache, signal: controller.signal });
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

function isRetryableFeedError(error: unknown) {
  if (error instanceof TypeError) return true;
  const message = error instanceof Error ? error.message : String(error || '');
  return message.startsWith('Timed out loading ')
    || /failed to fetch|networkerror|network request failed|load failed/i.test(message);
}

async function readCachedJson<T>(url: string): Promise<T | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cached = await caches.match(url);
    if (!cached || !cached.ok) return null;
    return await cached.json() as T;
  } catch {
    return null;
  }
}

function assertConsensusFeed(data: ConsensusFeed, url: string): ConsensusFeed {
  if (!Array.isArray(data.matches) || !data.matches.length) throw new Error(`Consensus feed is empty (${url})`);
  return hydrateConsensusFeed(data) as ConsensusFeed;
}

export async function loadConsensusBootFeed(): Promise<ConsensusFeed> {
  const data = await fetchJson<ConsensusFeed>(CONSENSUS_BOOT_URL, FEED_TIMEOUT_MS, { cache: 'default' });
  return assertConsensusFeed(data, CONSENSUS_BOOT_URL);
}

export async function loadFullConsensusFeed(): Promise<ConsensusFeed> {
  const data = await fetchJson<ConsensusFeed>(CONSENSUS_FULL_URL, FEED_TIMEOUT_MS, { cache: 'default' });
  return assertConsensusFeed(data, CONSENSUS_FULL_URL);
}

export async function loadConsensusFeed(): Promise<ConsensusFeed> {
  try {
    return await loadConsensusBootFeed();
  } catch {
    return await loadFullConsensusFeed();
  }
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
