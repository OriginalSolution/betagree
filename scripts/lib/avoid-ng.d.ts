import type { MarketConsensus, MatchCard } from '../../src/types';

export const BEST_PICK_MARKETS: string[];
export function isNgPick(market?: { market?: string | null; pick?: string | null; label?: string | null } | null): boolean;
export function bttsYesMarket(match: MatchCard): MarketConsensus | null;
export function ggMarketView(match: MatchCard, market?: MarketConsensus | null): MarketConsensus | null;
export function preferredBestMarket(match: MatchCard): MarketConsensus | null;
export function applyPreferredTop(match: MatchCard): MatchCard;
export function applyPreferredTops(matches: MatchCard[]): MatchCard[];
export function filterNgCandidates<T extends { market?: string | null; pick?: string | null; label?: string | null }>(candidates: T[]): T[];
