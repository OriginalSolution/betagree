export const TIER_MIN_SOURCES: 3;
export const TIER_SLIP_LIMIT: 50;
export const CONSENSUS_TIERS: Array<{ id: number; min: number; max: number; label: string }>;

export type ConsensusTierPick = {
  matchId: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  day?: string | null;
  market: string;
  pick: string;
  label: string;
  odds: number;
  agreeing: number;
  sources: number;
  agreement: number;
  blendedPick?: number;
  sitesAgree: string;
  tier: number;
  eventId: string;
  marketId: string;
  specifier: string | null;
  outcomeId: string;
  oddsException?: { isException: true; odds: number; cap: 1.42; headline: string; reasons: string[] } | null;
};

export type ConsensusTierGroup = {
  id: number | 'combined';
  label: string;
  legs: ConsensusTierPick[];
  chunks: ConsensusTierPick[][];
  pickCount: number;
  totalOdds: number | null;
};

export function agreementRatio(market?: { agreeing?: number | null; sources?: number | null; agreement?: number | null } | null): number;
export function tierForAgreement(ratio: number): number | null;
export function sitesAgreeText(agreeing?: number | null, sources?: number | null): string;
export function selectTierPick(match: unknown): ConsensusTierPick | null;
export function buildConsensusTiers(matches: unknown[], options?: { now?: Date; dayScope?: string }): {
  dayScope: string;
  date: string | null;
  minSources: number;
  tiers: ConsensusTierGroup[];
  combined: ConsensusTierGroup;
};
export function buildConsensusTierCatalog(matches: unknown[], options?: { now?: Date; dayScope?: string; idSuffix?: string }): Record<string, unknown>;
export function tierFeedId(tier: number, chunkIndex?: number, suffix?: string): string;
export function combinedFeedId(chunkIndex?: number, suffix?: string): string;
export function chunkLegs<T>(legs: T[], size?: number): T[][];
