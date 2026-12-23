import type { MarketConsensus, MatchCard } from '../../src/types';

export const BEST_PICK_MARKETS: string[];
export function isNgPick(market?: { market?: string | null; pick?: string | null; label?: string | null } | null): boolean;
export function preferredBestMarket(match: MatchCard, options?: { allowNg?: boolean }): MarketConsensus | null;
export function applyPreferredTop(match: MatchCard): MatchCard;
export function applyPreferredTops(matches: MatchCard[]): MatchCard[];
export function filterNgCandidates<T extends { market?: string | null; pick?: string | null; label?: string | null }>(candidates: T[], options?: { allowNg?: boolean }): T[];
