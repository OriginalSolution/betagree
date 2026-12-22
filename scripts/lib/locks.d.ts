import type { MatchCard } from '../../src/types';

export const LOCK_MIN_AGREEMENT: number;
export const LOCK_MIN_SOURCES: number;
export const LOCK_PREFERRED_SOURCES: number;
export function isLockCandidate(match: MatchCard, options?: { today?: string; localDay?: (date: Date) => string }): boolean;
export function selectTopLocks(matches: MatchCard[], options?: { today?: string; localDay?: (date: Date) => string; limit?: number }): MatchCard[];
