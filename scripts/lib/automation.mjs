export const AUTOMATION_CADENCE_HOURS = 1;
export const RELAY_SHARE_URL = 'https://p2u-relay-c0mn.onrender.com/sportybet/share';
export const RELAY_HEALTH_URL = 'https://p2u-relay-c0mn.onrender.com/health';
export const RELAY_ORIGIN = 'https://p2u-relay-c0mn.onrender.com';

export function flattenBookedSlips(bookedFeeds) {
  const rows = [];
  for (const feed of Object.values(bookedFeeds || {})) {
    if (!feed || typeof feed !== 'object') continue;
    if (feed.variants && typeof feed.variants === 'object') {
      for (const variant of Object.values(feed.variants)) rows.push(variant);
    } else {
      rows.push(feed);
    }
    if (Array.isArray(feed.slips)) rows.push(...feed.slips);
  }
  return rows;
}

export function countBookedSlips(bookedFeeds) {
  const slips = flattenBookedSlips(bookedFeeds);
  const codes = new Set();
  let booked = 0;
  let latestBookedAt = null;
  for (const slip of slips) {
    if (slip?.code) {
      booked += 1;
      codes.add(String(slip.code));
    }
    const bookedAt = Date.parse(slip?.bookedAt || '');
    if (Number.isFinite(bookedAt) && (latestBookedAt == null || bookedAt > latestBookedAt)) {
      latestBookedAt = bookedAt;
    }
  }
  return {
    attempted: slips.length,
    booked,
    liveCodes: codes.size,
    lastBookedAt: latestBookedAt ? new Date(latestBookedAt).toISOString() : null,
  };
}

export function buildAutomationMeta(feed, {
  now = new Date(),
  cadenceHours = AUTOMATION_CADENCE_HOURS,
} = {}) {
  const counts = countBookedSlips(feed?.bookedFeeds);
  const lastAutoRunAt = feed?.fetchedAt || counts.lastBookedAt || now.toISOString();
  const lastMs = Date.parse(lastAutoRunAt);
  const nextEstimatedRunAt = new Date(
    (Number.isFinite(lastMs) ? lastMs : now.getTime()) + cadenceHours * 3600000,
  ).toISOString();
  return {
    mode: 'autonomous',
    cadenceHours,
    lastAutoRunAt,
    nextEstimatedRunAt,
    lastBookedAt: counts.lastBookedAt,
    slipsBooked: counts.booked,
    slipsAttempted: counts.attempted,
    liveCodes: counts.liveCodes,
    liveSources: feed?.liveSources ?? null,
    totalSources: feed?.registeredSources ?? Object.keys(feed?.sources || {}).length,
  };
}

export async function warmupSportyBetRelay({
  fetchImpl = fetch,
  timeoutMs = 20000,
} = {}) {
  const targets = [
    { url: RELAY_HEALTH_URL, method: 'GET' },
    { url: RELAY_SHARE_URL, method: 'OPTIONS' },
    { url: `${RELAY_ORIGIN}/`, method: 'GET' },
  ];
  const results = [];
  for (const target of targets) {
    const started = Date.now();
    try {
      const response = await fetchImpl(target.url, {
        method: target.method,
        headers: { Accept: 'application/json,text/plain,*/*' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      results.push({
        ...target,
        ok: response.ok || response.status === 404 || response.status === 405,
        status: response.status,
        ms: Date.now() - started,
      });
      if (response.ok || response.status === 404 || response.status === 405) break;
    } catch (error) {
      results.push({
        ...target,
        ok: false,
        error: error.message,
        ms: Date.now() - started,
      });
    }
  }
  return {
    ok: results.some((row) => row.ok),
    results,
  };
}
