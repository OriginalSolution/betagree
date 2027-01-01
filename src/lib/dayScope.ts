import {
  DEFAULT_DAY_SCOPE,
  DAY_SCOPE_STORAGE_KEY,
  DAY_SCOPES,
  accraDateKey,
  bookedFeedIdForScope,
  dayGroupLabel,
  dayScopeCounts,
  dayScopeLabel,
  emptyDayScopeMessage,
  filterByDayScope,
  groupRowsByAccraDay,
  inDayScope,
  isLiveBookableKickoff,
  kickoffDateKey,
  marketDayFeedId,
  parseDayScope,
  readDayScopeFromSearch,
  resolveScopedBookedFeed,
  scopeBookedFeed,
  writeDayScopeSearch,
  MIN_USEFUL_DAY_LEGS,
  type DayScope,
} from '../../scripts/lib/day-scope';

export {
  DEFAULT_DAY_SCOPE,
  DAY_SCOPES,
  MIN_USEFUL_DAY_LEGS,
  accraDateKey,
  bookedFeedIdForScope,
  dayGroupLabel,
  dayScopeCounts,
  dayScopeLabel,
  emptyDayScopeMessage,
  filterByDayScope,
  groupRowsByAccraDay,
  inDayScope,
  isLiveBookableKickoff,
  kickoffDateKey,
  marketDayFeedId,
  parseDayScope,
  resolveScopedBookedFeed,
  scopeBookedFeed,
  type DayScope,
};


export function loadDayScope(): DayScope {
  if (typeof window === 'undefined') return DEFAULT_DAY_SCOPE;
  const fromUrl = readDayScopeFromSearch(window.location.search);
  if (fromUrl) return fromUrl;
  try {
    return parseDayScope(localStorage.getItem(DAY_SCOPE_STORAGE_KEY)) || DEFAULT_DAY_SCOPE;
  } catch {
    return DEFAULT_DAY_SCOPE;
  }
}

export function persistDayScope(scope: DayScope) {
  const resolved = parseDayScope(scope) || DEFAULT_DAY_SCOPE;
  try { localStorage.setItem(DAY_SCOPE_STORAGE_KEY, resolved); } catch { /* ignore quota */ }
  if (typeof window === 'undefined') return;
  const next = `${window.location.pathname}${writeDayScopeSearch(window.location.search, resolved)}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', next);
}
