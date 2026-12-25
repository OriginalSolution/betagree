import type { ConsensusFeed } from '../../src/types';

export function hydrateConsensusFeed(
  feed: ConsensusFeed | Record<string, unknown>,
  extras?: { detail?: unknown; markets?: unknown; bookedFeeds?: unknown },
): ConsensusFeed;

export function hydrateBookedFeeds(payload: unknown): Record<string, unknown>;
