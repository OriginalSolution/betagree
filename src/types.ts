export type MarketId = '1x2' | 'ou25' | 'btts';
export type SourceCategory = 'bookmaker' | 'statistical model' | 'community' | 'editorial' | string;

export type SourceHealth = {
  name: string;
  category?: SourceCategory;
  weight?: number;
  sisterGroup?: string | null;
  ok: boolean;
  count: number;
  ms: number;
  error: string | null;
  region?: string | null;
};

export type BreakdownRow = {
  source: string;
  name: string;
  pick: string;
  label: string;
  probability: number | null;
  probs: Record<string, number> | null;
  predictedScore: string | null;
};

export type MarketConsensus = {
  market: MarketId;
  pick: string | null;
  label: string | null;
  agreement: number | null;
  agreeing: number;
  sources: number;
  blended: Record<string, number> | null;
  blendedPick: number | null;
  sportyImplied: number | null;
  sportyOdds: number | null;
  valueEdge: number | null;
  positiveEdge: boolean;
  breakdown: BreakdownRow[];
};

export type MatchCard = {
  id: string;
  home: string;
  away: string;
  kickoff: string;
  league: string;
  homeLogo?: string | null;
  awayLogo?: string | null;
  form?: { home?: string | null; away?: string | null } | null;
  odds: Record<string, number | null | undefined>;
  sourceCount: number;
  contributingSources: string[];
  markets: Record<MarketId, MarketConsensus>;
  top: MarketConsensus | null;
};

export type ConsensusFeed = {
  product: string;
  fetchedAt: string;
  anchor: string;
  sources: Record<string, SourceHealth>;
  registry?: { id: string; name: string; category: string; weight: number }[];
  matchedFixtures: number;
  multiSourceMatches: number;
  highConsensusPicks?: number;
  topValueEdge?: number | null;
  matches: MatchCard[];
};
