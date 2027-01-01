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
export type MarketFilter = 'all' | '1x2' | 'dc' | 'dnb' | 'ou15' | 'ou25' | 'ou35' | 'btts' | 'ht' | 'team' | 'combos' | 'betmines';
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
  cached?: boolean;
  fallback?: boolean;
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
  derived?: boolean;
};

export type OddsException = {
  isException: true;
  odds: number;
  cap: 1.42;
  headline: string;
  reasons: string[];
};

export type LeagueBaseline = {
  league: string;
  sample: number;
  sufficient: boolean;
  avgXg: number | null;
  avgGoals: number | null;
  avgFormPpg: number | null;
  avgFtsRate: number | null;
  xgSample?: number;
  goalsSample?: number;
  formSample?: number;
  ftsSample?: number;
  note: string | null;
};

export type LeagueGoalBenchmark = {
  league: string;
  sample: number;
  sufficient: boolean;
  note: string | null;
  matchXg: number | null;
  leagueAvgXg: number | null;
  xgDelta: number | null;
  xgAvailable: boolean;
  matchGoals: number | null;
  leagueAvgGoals: number | null;
  goalsDelta: number | null;
  matchFts: number | null;
  leagueAvgFts: number | null;
  ftsDelta: number | null;
  matchForm: number | null;
  leagueAvgForm: number | null;
  formDelta: number | null;
  market: string | null;
  pick: string | null;
};

export type MatchXg = {
  available: boolean;
  home: number | null;
  away: number | null;
  total: number | null;
  source: string | null;
  note: string | null;
};

export type DnaDecision = {
  consensus: string;
  agreeing: number;
  sources: number;
  agreement: number | null;
  form: string;
  xg: MatchXg;
  fts: string;
  reasons: string[];
  aligned: boolean;
  contradicts: boolean;
  score: number;
  chosenMarket: string | null;
  chosenPick: string | null;
  steppedDownFrom: { market: string | null; pick: string | null; label: string | null; odds: number | null } | null;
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
  oddsException?: OddsException | null;
  dna?: { score: number; aligned: boolean; contradicts: boolean; reasons: string[] } | null;
  leagueGoalBenchmark?: LeagueGoalBenchmark | null;
  eligible?: boolean;
};

export type SportySelection = {
  eventId: string;
  marketId: string;
  specifier: string | null;
  outcomeId: string;
};

export type BookVariantId = 'market' | 'oddsAsc' | 'oddsDesc' | 'confidence' | 'kickoff' | 'safe' | 'balanced' | 'value';

export type BookedFeed = {
  id: string;
  label: string;
  code: string | null;
  loadUrl: string | null;
  region: string;
  legCount: number;
  combinedOdds: number | null;
  totalOdds?: number | null;
  oddsMin?: number | null;
  oddsMax?: number | null;
  sortLabel?: string | null;
  variant?: BookVariantId;
  dayScope?: string | null;
  date?: string | null;
  legs: Array<Record<string, unknown>>;
  bookedAt: string;
  error?: string;
  reused?: boolean;
  stale?: boolean;
  variants?: Partial<Record<BookVariantId, BookedFeed>>;
  slips?: BookedFeed[];
  dateKey?: string | null;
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
  day?: string | null;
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
  formDna?: FormDnaMatch | null;
  teamNews?: TeamNewsMatch | null;
  squadVerdict?: SquadVerdict | null;
  marketInvestigation?: MarketInvestigation | null;
  xg?: MatchXg | null;
  dnaProfile?: Record<string, unknown> | null;
  dnaDecision?: DnaDecision | null;
  leagueBaseline?: LeagueBaseline | null;
  leagueGoalBenchmark?: LeagueGoalBenchmark | null;
  oddsException?: OddsException | null;
  standingRulesApplied?: boolean;
  streaks?: Array<{ team: string; side: string; type: string; count: number; label: string }>;
  streakScore?: number;
  streakPick?: { market: string; pick: string; label: string } | null;
  streakDna?: StreakDna | null;
  dateKey?: string | null;
  kickoffIso?: string | null;
  dateLabel?: string | null;
  dateBucket?: StreakDateBucket | null;
  streakOnly?: boolean;
  betexPick?: { market: string | null; pick: string | null; label: string | null; odds: number | null; agreement: number | null; sources: number; booking?: SportySelection | null } | null;
  betkingPick?: { market: string | null; pick: string | null; label: string | null; odds: number | null; agreement: number | null; sources: number; booking?: SportySelection | null } | null;
  betminesPick?: { market: string | null; pick: string | null; label: string | null; odds: number | null; agreement: number | null; sources: number; agreeing?: number; booking?: SportySelection | null; score?: number | null } | null;
  betexSlip?: boolean;
  betking?: BetkingBoardRow | null;
}

export type BetexBoardRow = {
  eventId: string | null;
  matchId: string | null;
  home: string;
  away: string;
  league: string;
  kickoff: string | null;
  kickoffGmt: string | null;
  selection: string;
  selectionLabel: string;
  odds: number | null;
  sportyOdds: number | null;
  fairImpliedProb: number | null;
  marketImpliedProb: number | null;
  pricingEdgePct: number | null;
  vig1x2Pct: number | null;
  rules: string[];
  tags: string[];
  details: string[];
  tier: string | null;
  status: string;
  vetoReasons: string[];
  boosters: string[];
  teamNewsNotes: string | null;
  cup: boolean;
  cupRotation: boolean;
  onSlip: boolean;
  market: string | null;
  pick: string | null;
  agreement: number | null;
  sources: number;
  booking: SportySelection | null;
  formSummary: string | null;
  ftsSummary: string | null;
  newsSummary: string | null;
  dnaBadge: string | null;
  pricingEdgeNote: string | null;
  marketInvestigation?: MarketInvestigation | null;
  matched: boolean;
};

export type BetminesBoardRow = {
  id: string;
  matchId: string | null;
  home: string;
  away: string;
  league: string | null;
  kickoff: string;
  dateKey: string | null;
  tab?: string | null;
  market: string;
  pick: string;
  label: string | null;
  odds: number | null;
  score: number | null;
  trendPct: number | null;
  homeForm: string | null;
  awayForm: string | null;
  homeFts: number | null;
  awayFts: number | null;
  advancedFreq: number | null;
  leagueAlign: number | null;
  leagueAvgGoals: number | null;
  consensus: boolean;
  agreement: number | null;
  agreeing: number;
  sources: number;
  passesStatsFilter: boolean;
  booking: SportySelection | null;
};

export type BetminesDayGroup = {
  dateKey: string;
  rows: BetminesBoardRow[];
  slips: BetminesBoardRow[][];
};

export type BetminesTabBoard = {
  rows: BetminesBoardRow[];
  today: BetminesBoardRow[];
  week: BetminesBoardRow[];
  days: BetminesDayGroup[];
};

export type BetminesBoards = {
  generatedAt?: string;
  premium?: boolean;
  reachable?: boolean;
  transport?: string | null;
  xgAvailable?: boolean;
  consensusMarket: BetminesTabBoard;
  tabs: Record<string, BetminesTabBoard>;
};

export type BetkingBoardRow = {
  id: string;
  betkingId: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  matched: boolean;
  popular: boolean;
  betkingOdds: Record<string, number>;
  betkingFavorite: { pick: string; probability: number; probs: Record<string, number> } | null;
  betkingFavoriteOdds: number | null;
  consensusPick: string | null;
  consensusLabel: string | null;
  consensusMarket: string | null;
  agreement: number | null;
  sources: number;
  agreeing: number;
  sportyOdds: number | null;
  valueEdge: number | null;
  oddsDelta: number | null;
  formSummary: string | null;
  ftsSummary: string | null;
  newsSummary: string | null;
  dnaBadge: string | null;
  booking: SportySelection | null;
  excludeFromSlips: boolean;
  marketInvestigation?: MarketInvestigation | null;
}

export type StreakEligibility = 'eligible' | 'flagged' | 'excluded';
export type StreakDateBucket = 'today' | 'longWeek' | 'later' | 'past';

export type StreakDna = {
  eligibility: StreakEligibility;
  confirmed?: boolean;
  flagged?: boolean;
  excluded?: boolean;
  dnaReasons: string[];
  formSummary: string | null;
  ftsSummary: string | null;
  newsSummary: string | null;
  flags?: string[];
  verdict?: 'confirm' | 'flag' | 'downgrade' | null;
  dateKey: string | null;
  kickoffIso: string | null;
  dateLabel: string;
  dateBucket: StreakDateBucket;
  today?: boolean;
  longWeek?: boolean;
};

export type StreakCard = {
  id: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  dateKey: string | null;
  kickoffIso: string | null;
  dateLabel: string;
  dateBucket: StreakDateBucket;
  streaks: Array<{ team: string; side: string; type: string; count: number; label: string }>;
  streakScore: number;
  streakPick: { market: string; pick: string; label: string } | null;
  eligibility: StreakEligibility;
  dnaReasons: string[];
  formSummary: string | null;
  ftsSummary: string | null;
  newsSummary: string | null;
  formDna?: FormDnaMatch | null;
  teamNews?: TeamNewsMatch | null;
  squadVerdict?: SquadVerdict | null;
  streakOnly?: boolean;
  markets?: Record<string, MarketConsensus>;
  odds?: Record<string, number | null | undefined>;
  top?: MarketConsensus | null;
};

export type StreakStats = {
  total: number;
  eligible: number;
  flagged: number;
  excluded: number;
  today: number;
  longWeek: number;
  allDates: number;
  todayEligible: number;
  longWeekEligible: number;
  allEligible: number;
};

export type FormSplit = {
  played: number;
  last5: string;
  ppg: number | null;
  gfPg: number | null;
  gaPg: number | null;
  ftsCount: number;
  ftsRate: number | null;
  csCount: number;
  csRate: number | null;
};

export type FormDna = {
  source: string | null;
  played: number;
  last5: string;
  last10: string;
  wins5: number;
  draws5: number;
  losses5: number;
  wins10: number;
  ppg: number | null;
  gfPg: number | null;
  gaPg: number | null;
  ftsCount: number;
  ftsRate: number | null;
  csCount: number;
  csRate: number | null;
  home: FormSplit;
  away: FormSplit;
};

export type FormDnaMatch = {
  available: boolean;
  cup?: boolean;
  home: FormDna;
  away: FormDna;
};

export type SquadPlayer = {
  name: string;
  position?: string | null;
  status?: string;
  reason?: string | null;
};

export type TeamNewsSide = {
  team?: string;
  out: SquadPlayer[];
  doubtful: SquadPlayer[];
  suspended: SquadPlayer[];
  missingDefenders: number;
  missingAttackers: number;
  topScorerOut?: boolean;
  xiStatus?: string | null;
  formation?: string | null;
  xi?: SquadPlayer[];
  rotation?: { core: number; kept: number; rested: number; ratio: number | null } | null;
};

export type TeamNewsMatch = {
  available: boolean;
  cup?: boolean;
  competition?: string;
  sources?: string[];
  home: TeamNewsSide;
  away: TeamNewsSide;
};

export type MarketInvestigationVerdict = 'trap' | 'caution' | 'value';
export type MarketInvestigationDriver = 'injuries' | 'rotation' | 'form_fts' | 'odds_drift' | 'away_trap' | 'clean_value';

export type MarketInvestigation = {
  triggered: boolean;
  verdict: MarketInvestigationVerdict;
  driver: MarketInvestigationDriver;
  headline: string;
  oddsSummary: string;
  reasons: string[];
  sourcesChecked: string[];
  triggerReasons?: string[];
  gapPp?: number | null;
};

export type SquadVerdict = {
  available: boolean;
  verdict: 'confirm' | 'flag' | 'downgrade' | null;
  badge: string | null;
  detail: string | null;
  flags: string[];
  reasons: string[];
  confidenceDelta: number;
  adjustedConfidence: number | null;
  oddsBand: string | null;
  recommended?: { market: string; pick: string; label: string; shortLabel: string; odds: number } | null;
  trapAlert: boolean;
  trapReason: string | null;
  excludeFromLocks: boolean;
  excludeFromSlips: boolean;
  formLine: string | null;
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
  squadIntel?: Record<string, unknown> | null;
  squadVerdicts?: { confirm: number; flag: number; downgrade: number; form: number };
  highOddsIntel?: { investigated: number; trap: number; caution: number; value: number };
  streakStats?: StreakStats;
  streakBoard?: StreakCard[];
  betexBoard?: BetexBoardRow[];
  betKingBoard?: BetkingBoardRow[];
  betminesBoards?: BetminesBoards;
  bookedFeeds?: Record<string, BookedFeed>;
  automation?: {
    mode?: string;
    cadenceHours?: number;
    lastAutoRunAt?: string | null;
    nextEstimatedRunAt?: string | null;
    lastBookedAt?: string | null;
    slipsBooked?: number;
    slipsAttempted?: number;
    liveCodes?: number;
    liveSources?: number | null;
    totalSources?: number | null;
  };
  leagueBaselines?: Record<string, LeagueBaseline>;
  rules?: {
    noSrl?: boolean;
    noNg?: boolean;
    maxOdds?: number;
    exceptionsRequireReasons?: boolean;
    formXgFtsCore?: boolean;
    leagueGoalBenchmarks?: boolean;
    consensusFirst?: boolean;
  };
  marketCoverage?: { total: number; counts: Record<string, number> };
  slim?: boolean;
  boot?: boolean;
  bootMatchCount?: number;
  fullMatchCount?: number;
  bootPath?: string;
  fullPath?: string;
  matches: MatchCard[];
  trackRecord?: {
    updatedAt: string | null;
    pendingCount: number;
    settledCount: number;
    settledConsensus: number;
    pendingConsensus: number;
    hitRate: number | null;
    roi: number | null;
  };
};

export type TrackRecordKpis = {
  settled: number;
  won: number;
  lost: number;
  void: number;
  winRate: number | null;
  hitRate: number | null;
  roi: number | null;
  profit: number;
  stake: number;
  streak: { type: 'WON' | 'LOST' | null; count: number; label: string };
  asOf?: string;
};

export type TrackRecordPick = {
  id: string;
  matchId?: string | null;
  date: string | null;
  kickoff: string | null;
  home: string;
  away: string;
  fixture: string;
  league: string | null;
  market: string;
  marketLabel: string;
  pick: string;
  label: string;
  odds: number | null;
  source: string;
  sourceName: string;
  verdict?: string | null;
  verdictLabel?: string | null;
  investigationHeadline?: string | null;
  score?: { home: number; away: number };
  finalScore: string;
  outcome: 'WON' | 'LOST' | 'VOID';
  profit?: number;
  scoreSource: string;
  settledAt?: string;
};

export type TrackRecordSource = {
  id: string;
  name: string;
  graded: number;
  wins: number;
  losses: number;
  hitRate: number | null;
  roi: number | null;
  weight: number;
  baseWeight: number;
  autoWeighted: boolean;
  weightBadge: string;
};

export type TrackRecordFeed = {
  schema: string;
  updatedAt: string | null;
  pendingCount: number;
  settledCount: number;
  pending: Array<Partial<TrackRecordPick>>;
  settled: TrackRecordPick[];
  kpis: {
    overall: TrackRecordKpis;
    today: TrackRecordKpis;
    week: TrackRecordKpis;
    allTime: TrackRecordKpis;
    pendingConsensus: number;
    settledConsensus: number;
  };
  sources: TrackRecordSource[];
  markets: Array<TrackRecordKpis & { market: string; label: string }>;
  verdicts: Array<TrackRecordKpis & { verdict: string; label: string }>;
  weights?: Record<string, number>;
  scoreboard?: { source: string; finished: number; verifiedAt: string | null };
};
