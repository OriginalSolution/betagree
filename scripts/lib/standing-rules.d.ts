import type { MarketConsensus, MatchCard } from '../../src/types';

export const MAX_ODDS_CAP: 1.42;
export const MIN_LEAGUE_SAMPLE: number;
export const FEED_RULES: {
  noSrl: true;
  noNg: true;
  maxOdds: 1.42;
  exceptionsRequireReasons: true;
  formXgFtsCore: true;
  leagueGoalBenchmarks: true;
};

export function isGoalMarket(marketId?: string | null): boolean;
export function pickOdds(row?: { sportyOdds?: number | null; odds?: number | null } | null): number | null;
export function hasDocumentedException(row?: { oddsException?: MatchCard['oddsException'] } | null): boolean;
export function isOverCap(row?: { sportyOdds?: number | null; odds?: number | null } | null): boolean;
export function allowsDisplayedPick(row?: { pick?: string | null; label?: string | null; sportyOdds?: number | null; odds?: number | null; oddsException?: MatchCard['oddsException']; market?: string | null } | null): boolean;
export function isUndocumentedOverCap(row?: { sportyOdds?: number | null; odds?: number | null; oddsException?: MatchCard['oddsException'] } | null): boolean;
export function isConsensusPick(market?: { pick?: string | null; sources?: number | null; agreement?: number | null; market?: string | null; label?: string | null } | null): boolean;
export function consensusLabel(market?: { pick?: string | null; agreeing?: number | null; sources?: number | null; agreement?: number | null } | null): string;
export function extractMatchXg(match: MatchCard | Record<string, unknown>): NonNullable<MatchCard['xg']>;
export function computeLeagueBaselines(matches: MatchCard[]): Record<string, NonNullable<MatchCard['leagueBaseline']>>;
export function scoreMarketDna(match: MatchCard, market: MarketConsensus | null, baselines?: Record<string, unknown> | null): { score: number; aligned: boolean; contradicts: boolean; reasons: string[] };
export function selectCappedMarket(match: MatchCard, options?: { marketIds?: string[] | null; baselines?: Record<string, unknown> | null; preferStepDown?: boolean }): MarketConsensus | null;
export function capMarketView(match: MatchCard, market: MarketConsensus | null, options?: { marketIds?: string[] | null; baselines?: Record<string, unknown> | null }): MarketConsensus | null;
export function preferredCappedMarket(match: MatchCard, baselines?: Record<string, unknown> | null): MarketConsensus | null;
export function applyStandingRulesToMatch(match: MatchCard, baselines: Record<string, unknown>): MatchCard;
export function applyStandingRules(matches: MatchCard[], options?: { baselines?: Record<string, unknown> | null }): { leagueBaselines: Record<string, NonNullable<MatchCard['leagueBaseline']>>; matches: MatchCard[] };
export function applyStandingRulesToFeed<T extends { matches?: MatchCard[]; leagueBaselines?: Record<string, unknown>; rules?: Record<string, unknown> }>(feed: T): T;
export function filterCappedLegs<T>(legs: T[], matchesById?: Map<string, MatchCard> | null): T[];
