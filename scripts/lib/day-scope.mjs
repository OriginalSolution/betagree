export const ACCRA_TZ = 'Africa/Accra';
export const DAY_SCOPE_STORAGE_KEY = 'betagree-day-scope';
export const DAY_SCOPE_QUERY_KEY = 'day';
export const BOOKING_KICKOFF_BUFFER_MS = 5 * 60 * 1000;
export const DAY_SCOPES = ['today', 'tomorrow', 'next3', 'all'];
export const DEFAULT_DAY_SCOPE = 'today';
export const MIN_USEFUL_DAY_LEGS = 3;

export const DAY_SCOPE_LABELS = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  next3: 'Next 3 days',
  all: 'All',
};

export function accraDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-CA', { timeZone: ACCRA_TZ });
}

export function addDateKeyDays(dateKey, days) {
  if (!dateKey) return null;
  const start = Date.parse(`${dateKey}T00:00:00.000Z`);
  if (!Number.isFinite(start)) return null;
  return accraDateKey(new Date(start + Number(days) * 86400000));
}

export function kickoffDateKey(kickoff) {
  if (!kickoff) return null;
  return accraDateKey(kickoff);
}

export function dayGroupLabel(dateKey, now = new Date()) {
  const today = accraDateKey(now);
  if (!dateKey) return 'Unknown date';
  if (dateKey === today) return 'Today';
  if (dateKey === addDateKeyDays(today, 1)) return 'Tomorrow';
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ACCRA_TZ });
}

export function groupRowsByAccraDay(rows, now = new Date()) {
  const groups = [];
  const byDay = new Map();
  for (const row of rows || []) {
    const dateKey = kickoffDateKey(row?.kickoff) || 'unknown';
    if (!byDay.has(dateKey)) {
      const group = { dateKey, label: dayGroupLabel(dateKey, now), rows: [] };
      byDay.set(dateKey, group);
      groups.push(group);
    }
    byDay.get(dateKey).rows.push(row);
  }
  return groups.sort((a, b) => String(a.dateKey).localeCompare(String(b.dateKey)));
}

export function marketDayFeedId(feedId, dateKey, now = new Date()) {
  const today = accraDateKey(now);
  if (!feedId || !dateKey) return feedId;
  if (dateKey === today) return feedId;
  if (dateKey === addDateKeyDays(today, 1)) return `${feedId}-tomorrow`;
  return `${feedId}-day-${dateKey}`;
}

export function parseDayScope(value) {
  const raw = String(value || '').trim().toLowerCase().replace(/[_-]/g, '');
  if (raw === 'today' || raw === 'todays') return 'today';
  if (raw === 'tomorrow' || raw === 'tmr' || raw === 'tmrw') return 'tomorrow';
  if (raw === 'next3' || raw === 'next3days' || raw === '3days' || raw === 'threedays') return 'next3';
  if (raw === 'all' || raw === 'alldates' || raw === 'any') return 'all';
  return null;
}

export function dayScopeLabel(scope) {
  return DAY_SCOPE_LABELS[scope] || DAY_SCOPE_LABELS[DEFAULT_DAY_SCOPE];
}

export function isLiveBookableKickoff(kickoff, nowMs = Date.now(), bufferMs = BOOKING_KICKOFF_BUFFER_MS) {
  const start = Date.parse(kickoff || '');
  if (!Number.isFinite(start)) return true;
  return start > nowMs + bufferMs;
}

export function inDayScope(kickoff, scope = DEFAULT_DAY_SCOPE, now = new Date(), { requireLive = true } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (requireLive && !isLiveBookableKickoff(kickoff, nowMs)) return false;
  const resolved = parseDayScope(scope) || DEFAULT_DAY_SCOPE;
  if (resolved === 'all') return true;
  const day = kickoffDateKey(kickoff);
  if (!day) return resolved === 'all';
  const today = accraDateKey(nowDate);
  if (!today) return false;
  if (resolved === 'today') return day === today;
  if (resolved === 'tomorrow') return day === addDateKeyDays(today, 1);
  if (resolved === 'next3') {
    const last = addDateKeyDays(today, 2);
    return day >= today && day <= last;
  }
  return true;
}

export function filterByDayScope(rows, scope = DEFAULT_DAY_SCOPE, now = new Date(), options = {}) {
  return (rows || []).filter((row) => inDayScope(row?.kickoff, scope, now, options));
}

export function dayScopeCounts(rows, now = new Date(), options = {}) {
  const list = rows || [];
  return {
    today: filterByDayScope(list, 'today', now, options).length,
    tomorrow: filterByDayScope(list, 'tomorrow', now, options).length,
    next3: filterByDayScope(list, 'next3', now, options).length,
    all: filterByDayScope(list, 'all', now, options).length,
  };
}

export function bookedFeedIdForScope(feedId, scope = DEFAULT_DAY_SCOPE) {
  const id = String(feedId || '');
  const resolved = parseDayScope(scope) || DEFAULT_DAY_SCOPE;
  if (!id) return id;
  if (resolved === 'today') {
    if (id === 'streaks') return 'streaks-today';
    return id;
  }
  if (id === 'streaks' || id === 'streaks-today' || id === 'streaks-long-week' || id === 'streaks-tomorrow') {
    if (resolved === 'tomorrow') return 'streaks-tomorrow';
    if (resolved === 'all' || resolved === 'next3') return 'streaks';
  }
  if (resolved === 'tomorrow') return `${id}-tomorrow`;
  if (resolved === 'next3') return `${id}-next3`;
  if (resolved === 'all') return `${id}-all`;
  return id;
}

export function resolveScopedBookedFeed(bookedFeeds, feedId, scope = DEFAULT_DAY_SCOPE, now = new Date()) {
  if (!bookedFeeds) return null;
  const resolved = parseDayScope(scope) || DEFAULT_DAY_SCOPE;
  const scopedId = bookedFeedIdForScope(feedId, resolved);
  const direct = bookedFeeds[scopedId] || (resolved === 'today' ? bookedFeeds[feedId] : null);
  if (direct) return scopeBookedFeed(direct, resolved, now);
  if (resolved === 'all' && bookedFeeds[feedId]) return scopeBookedFeed(bookedFeeds[feedId], 'all', now);
  return null;
}

export function scopeBookedFeed(feed, scope = DEFAULT_DAY_SCOPE, now = new Date()) {
  if (!feed) return null;
  const resolved = parseDayScope(scope) || DEFAULT_DAY_SCOPE;
  const variants = feed.variants
    ? Object.fromEntries(Object.entries(feed.variants).map(([id, variant]) => [id, scopeBookedFeed(variant, resolved, now)]))
    : undefined;
  const originalLegs = feed.legs || [];
  const legs = filterByDayScope(originalLegs, resolved, now, { requireLive: false });
  const mixed = originalLegs.some((leg) => !inDayScope(leg?.kickoff, resolved, now, { requireLive: false }));
  const declared = parseDayScope(feed.dayScope);
  const trustworthy = declared
    ? declared === resolved
    : resolved === 'all' || !mixed;
  const odds = legs.map((leg) => Number(leg.odds)).filter((value) => Number.isFinite(value) && value > 1);
  return {
    ...feed,
    variants,
    legs,
    legCount: legs.length,
    dayScope: declared || resolved,
    oddsMin: odds.length ? Math.min(...odds) : null,
    oddsMax: odds.length ? Math.max(...odds) : null,
    code: trustworthy ? feed.code || null : null,
    loadUrl: trustworthy ? feed.loadUrl || null : null,
  };
}

export function scopedFeedLabel(baseLabel, scope, dateKey) {
  const label = dayScopeLabel(scope);
  return dateKey ? `${label} · ${baseLabel} · ${dateKey}` : `${label} · ${baseLabel}`;
}

export function emptyDayScopeMessage(scope, count = 0) {
  const label = dayScopeLabel(scope);
  if (scope === 'today' || scope === DEFAULT_DAY_SCOPE) {
    if (!count) {
      return 'No eligible Today games are left to book. Switch to Tomorrow or All — this slip will not be padded with later days.';
    }
    return `Only ${count} eligible Today ${count === 1 ? 'game is' : 'games are'} still bookable. This slip stays Today-only and will not be padded with later days.`;
  }
  if (!count) return `No eligible ${label} games are left to book.`;
  return `Only ${count} eligible ${label} ${count === 1 ? 'game is' : 'games are'} still bookable.`;
}

export function readDayScopeFromSearch(search) {
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    return parseDayScope(params.get(DAY_SCOPE_QUERY_KEY) || params.get('scope'));
  } catch {
    return null;
  }
}

export function writeDayScopeSearch(search, scope) {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  params.set(DAY_SCOPE_QUERY_KEY, parseDayScope(scope) || DEFAULT_DAY_SCOPE);
  const next = params.toString();
  return next ? `?${next}` : '';
}
