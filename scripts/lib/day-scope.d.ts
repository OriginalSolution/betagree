export const ACCRA_TZ: 'Africa/Accra';
export const DAY_SCOPE_STORAGE_KEY: string;
export const DAY_SCOPE_QUERY_KEY: string;
export const BOOKING_KICKOFF_BUFFER_MS: number;
export const DAY_SCOPES: readonly ['today', 'tomorrow', 'next3', 'all'];
export const DEFAULT_DAY_SCOPE: 'today';
export const MIN_USEFUL_DAY_LEGS: number;
export const DAY_SCOPE_LABELS: Record<DayScope, string>;

export type DayScope = 'today' | 'tomorrow' | 'next3' | 'all';

export function accraDateKey(value: string | number | Date): string | null;
export function addDateKeyDays(dateKey: string | null | undefined, days: number): string | null;
export function kickoffDateKey(kickoff?: string | null): string | null;
export function dayGroupLabel(dateKey?: string | null, now?: Date | number | string): string;
export function groupRowsByAccraDay<T extends { kickoff?: string | null }>(
  rows: T[] | null | undefined,
  now?: Date | number | string,
): Array<{ dateKey: string; label: string; rows: T[] }>;
export function marketDayFeedId(feedId: string, dateKey: string, now?: Date | number | string): string;
export function parseDayScope(value?: string | null): DayScope | null;
export function dayScopeLabel(scope?: string | null): string;
export function isLiveBookableKickoff(kickoff?: string | null, nowMs?: number, bufferMs?: number): boolean;
export function inDayScope(
  kickoff?: string | null,
  scope?: DayScope | string | null,
  now?: Date | number | string,
  options?: { requireLive?: boolean },
): boolean;
export function filterByDayScope<T extends { kickoff?: string | null }>(
  rows: T[] | null | undefined,
  scope?: DayScope | string | null,
  now?: Date | number | string,
  options?: { requireLive?: boolean },
): T[];
export function dayScopeCounts(
  rows: Array<{ kickoff?: string | null }> | null | undefined,
  now?: Date | number | string,
  options?: { requireLive?: boolean },
): Record<DayScope, number>;
export function bookedFeedIdForScope(feedId: string, scope?: DayScope | string | null): string;
export function resolveScopedBookedFeed<T>(
  bookedFeeds: Record<string, T> | null | undefined,
  feedId: string,
  scope?: DayScope | string | null,
  now?: Date | number | string,
): T | null;
export function scopeBookedFeed<T>(feed: T | null | undefined, scope?: DayScope | string | null, now?: Date | number | string): T | null;
export function scopedFeedLabel(baseLabel: string, scope?: DayScope | string | null, dateKey?: string | null): string;
export function emptyDayScopeMessage(scope?: DayScope | string | null, count?: number): string;
export function readDayScopeFromSearch(search: string): DayScope | null;
export function writeDayScopeSearch(search: string, scope?: DayScope | string | null): string;
