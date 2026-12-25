import type { BookedFeed, ConsensusFeed } from '../types';

export function countLiveSportyBetCodes(bookedFeeds?: Record<string, BookedFeed> | null) {
  const codes = new Set<string>();
  for (const feed of Object.values(bookedFeeds || {})) {
    if (feed?.code) codes.add(feed.code);
    for (const variant of Object.values(feed?.variants || {})) {
      if (variant?.code) codes.add(variant.code);
    }
  }
  return codes.size;
}

export function latestBookedAt(bookedFeeds?: Record<string, BookedFeed> | null) {
  let latest = 0;
  const consider = (value?: string | null) => {
    const ms = Date.parse(value || '');
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  };
  for (const feed of Object.values(bookedFeeds || {})) {
    consider(feed?.bookedAt);
    for (const variant of Object.values(feed?.variants || {})) consider(variant?.bookedAt);
  }
  return latest ? new Date(latest).toISOString() : null;
}

export function automationStatus(feed?: ConsensusFeed | null) {
  const bookedAt = feed?.automation?.lastBookedAt || latestBookedAt(feed?.bookedFeeds) || feed?.automation?.lastAutoRunAt || feed?.fetchedAt || null;
  const liveCodes = feed?.automation?.liveCodes ?? countLiveSportyBetCodes(feed?.bookedFeeds);
  return {
    bookedAt,
    liveCodes,
    slipsBooked: feed?.automation?.slipsBooked ?? null,
    cadenceHours: feed?.automation?.cadenceHours ?? 1,
    liveSources: feed?.automation?.liveSources ?? feed?.liveSources ?? null,
    totalSources: feed?.automation?.totalSources ?? feed?.registeredSources ?? null,
  };
}
