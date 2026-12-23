export type MarketId =
  | '1x2'
  | 'dc'
  | 'dnb'
  | 'ou15'
  | 'ou25'
  | 'ou35'
  | 'btts'
  | 'ht1x2'
  | 'htdc'
  | 'htou05'
  | 'htou15'
  | 'homeOu05'
  | 'homeOu15'
  | 'awayOu05'
  | 'awayOu15'
  | 'combo1x2Btts'
  | 'comboOu25Btts'
  | 'combo1x2Ou25'
  | 'comboDcBtts'
  | 'comboDcOu15'
  | 'comboDcOu25';
export type MarketFilter = 'all' | '1x2' | 'dc' | 'dnb' | 'ou15' | 'ou25' | 'ou35' | 'btts' | 'ht' | 'team' | 'combos';
export type SourceCategory = 'bookmaker' | 'statistical model' | 'community' | 'editorial' | string;

export type SourceHealth = {
  name: string;
  category?: SourceCategory;
  weight?: number;
  baseWeight?: number;
  sisterGroup?: string | null;
  ok: boolean;
  count: number;
  ms: number;
  error: string | null;
  region?: string | null;
  graded?: number;
  hitRate?: number | null;
  brier?: number | null;
  trackingLabel?: string | null;
  topModel?: boolean;
};

export type BreakdownRow = {
  source: string;
  name: string;
  category?: string | null;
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
  blended?: Record<string, number> | null;
  blendedPick: number | null;
  sportyImplied: number | null;
  sportyOdds: number | null;
  valueEdge: number | null;
  positiveEdge: boolean;
  booking?: SportySelection | null;
  breakdown: BreakdownRow[];
};

export type SportySelection = {
  eventId: string;
  marketId: string;
  specifier: string | null;
  outcomeId: string;
};

export type BookedFeed = {
  id: string;
  label: string;
  code: string | null;
  loadUrl: string | null;
  region: string;
  legCount: number;
  combinedOdds: number | null;
  legs: Array<Record<string, unknown>>;
  bookedAt: string;
  error?: string;
  reused?: boolean;
  stale?: boolean;
};

export type TrapSignal = {
  alert: boolean;
  market: string;
  tipsterPick: string | null;
  tipsterShare: number | null;
  tipsterSources: number;
  modelPick: string | null;
  modelShare: number | null;
  modelSources: number;
  oddsFavorite: string | null;
  reason: string | null;
};

export type ChaosSignal = {
  score: number | null;
  entropy: number | null;
  high: boolean;
  split: boolean;
};

export type SteamSignal = {
  confirmed: boolean;
  status: 'collecting' | 'steady' | 'confirmed' | 'unavailable' | string;
  deltaOdds: number | null;
  impliedShift: number | null;
};

export type PricingEdgeFlags = {
  confirmed: boolean;
  counter: boolean;
  vetoed: boolean;
  cupRotation: boolean;
  pending: boolean;
  betKings: boolean;
};

export type PricingEdgeMatchSignal = {
  joined: boolean;
  signal: 'confirmed' | 'counter' | 'vetoed' | 'cup_rotation' | 'pending' | null;
  flags: PricingEdgeFlags;
  note: string | null;
  excludeFromLocks: boolean;
  excludeFromSlips: boolean;
  pivot?: {
    selection: string | null;
    selectionLabel: string | null;
    odds: number | null;
  } | null;
  confirming?: { selectionLabel: string; odds: number | null; rules: string[]; fairImpliedProb: number | null; vig1x2Pct: number | null } | null;
  opposing?: { selectionLabel: string; odds: number | null } | null;
  vetoHit?: { selectionLabel: string; vetoReasons: string[] } | null;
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
  selections?: Record<string, { marketId: string; specifier: string | null; outcomes: Record<string, { outcomeId: string; odds: number | null }> }> | null;
  outcomeIds?: Record<string, string> | null;
  oddsSources?: Record<string, string> | null;
  oddsMeta?: {
    carriedForward?: boolean;
    live?: boolean;
    liveSporty?: boolean;
    primary?: string;
  } | null;
  openingOdds?: Record<string, number | null | undefined> | null;
  previousOdds?: Record<string, number | null | undefined> | null;
  sourceCount: number;
  contributingSources: string[];
  markets: Record<MarketId, MarketConsensus>;
  top: MarketConsensus | null;
  trap?: TrapSignal;
  chaos?: ChaosSignal;
  steam?: SteamSignal;
  vig1x2Pct?: number | null;
  highVig?: boolean;
  fair1x2?: { home: number; draw: number; away: number } | null;
  fairDc?: { dc1x: number; dc12: number; dcX2: number } | null;
  pricingEdge?: PricingEdgeMatchSignal;
  excludeFromLocks?: boolean;
  excludeFromSlips?: boolean;
  betKings?: boolean;
  dcAlternative?: {
    market: 'dc';
    pick: string;
    selection: string;
    label: string;
    odds: number;
    fair: number | null;
    reason: string;
  } | null;
  streaks?: Array<{ team: string; side: string; type: string; count: number; label: string }>;
  streakScore?: number;
  streakPick?: { market: string; pick: string; label: string } | null;
};

export type AccuracySource = {
  graded: number;
  wins: number;
  losses: number;
  hitRate: number | null;
  brier: number | null;
  tracking: boolean;
  label: string | null;
};

export type GradedResult = {
  id: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  score: { home: number; away: number };
  source: string;
  picks: number;
};

export type ConsensusFeed = {
  product: string;
  fetchedAt: string;
  anchor: string;
  sources: Record<string, SourceHealth>;
  registry?: { id: string; name: string; category: string; weight: number }[];
  accuracy?: {
    updatedAt: string | null;
    status: string;
    gradedMatches: number;
    sources: Record<string, AccuracySource>;
    recent: GradedResult[];
  };
  topModelIds?: string[];
  history?: { odds: string; accuracy: string; finishedResults: number };
  registeredSources?: number;
  liveSources?: number;
  independentVoices?: number;
  registeredVoices?: number;
  matchedFixtures: number;
  oddsCoverage?: {
    total: number;
    oneXtwo: number;
    ou25: number;
    btts: number;
    doubleChance: number;
    oneXtwoPct: number;
    ou25Pct: number;
    bttsPct: number;
    doubleChancePct: number;
  };
  multiSourceMatches: number;
  highConsensusPicks?: number;
  trapAlerts?: number;
  chaosMatches?: number;
  steamConfirmed?: number;
  topValueEdge?: number | null;
  bookedFeeds?: Record<string, BookedFeed>;
  marketCoverage?: { total: number; counts: Record<string, number> };
  matches: MatchCard[];
};
