export type PricingEdgeStatus = 'APPROVED' | 'PENDING_TEAM_NEWS' | 'VETOED' | string;

export type PricingEdgeLeg = {
  eventId: string | null;
  kickoffGmt: string | null;
  kickoff: string | null;
  home: string;
  away: string;
  match: string;
  league: string;
  cup: boolean;
  selection: string;
  selectionLabel: string;
  odds: number | null;
  fairImpliedProb: number | null;
  vig1x2Pct: number | null;
  rules: string[];
  tags: string[];
  details: string[];
  tier: string | null;
  status: PricingEdgeStatus;
  vetoReasons: string[];
  boosters: string[];
  teamNewsNotes: string | null;
  sporty: { eventId?: string; marketId?: string; specifier?: string | null; outcomeId?: string } | null;
  result: string | null;
  score: string | null;
};

export type PricingEdgePivot = {
  eventId: string | null;
  match: string;
  home: string;
  away: string;
  kickoffGmt: string | null;
  triggerFlags: string[];
  vetoedOnMatch: string[];
  selection: string | null;
  selectionLabel: string | null;
  odds: number | null;
  fairImpliedProb: number | null;
  vig1x2Pct: number | null;
  tier: string | null;
  details: string[];
  note: string | null;
  status: string;
};

export type PricingEdgeFeed = {
  schema: string;
  model: string;
  date: string | null;
  publishedAt: string | null;
  stage: string;
  status: string;
  source: string | null;
  shareCode: string | null;
  link: string | null;
  pendingTeamNews: boolean;
  slip: { nLegs: number; totalOdds: number | null; legs: PricingEdgeLeg[] };
  legs: PricingEdgeLeg[];
  approved: PricingEdgeLeg[];
  pending: PricingEdgeLeg[];
  vetoed: PricingEdgeLeg[];
  pivots: PricingEdgePivot[];
};

export type PricingEdgeSignal = {
  joined: boolean;
  signal: 'confirmed' | 'counter' | 'vetoed' | 'cup_rotation' | 'pending' | null;
  flags: {
    confirmed: boolean;
    counter: boolean;
    vetoed: boolean;
    cupRotation: boolean;
    pending: boolean;
    betKings: boolean;
  };
  note: string | null;
  legs: PricingEdgeLeg[];
  approved: PricingEdgeLeg[];
  vetoed: PricingEdgeLeg[];
  pending: PricingEdgeLeg[];
  pivot: PricingEdgePivot | null;
  confirming?: PricingEdgeLeg | null;
  opposing?: PricingEdgeLeg | null;
  vetoHit?: PricingEdgeLeg | null;
  excludeFromLocks: boolean;
  excludeFromSlips: boolean;
};

export function gmtDate(now?: Date): string;
export function normalizePricingEdgeFeed(raw: unknown): PricingEdgeFeed | null;
export function feedNotice(feed: PricingEdgeFeed | null, today?: string): string | null;
export function feedIsCurrent(feed: PricingEdgeFeed | null, today?: string): boolean;
export function applyPricingEdge<T>(matches: T[], feed: PricingEdgeFeed | null, options?: { today?: string; requireCurrent?: boolean }): T[];
export function betKingsMatches<T extends { betKings?: boolean }>(matches: T[]): T[];
export function classifyPricingEdge(match: unknown, feed: PricingEdgeFeed | null): PricingEdgeSignal;
export function selectionsAgree(consensusSel: string | null, edgeSel: string | null): boolean;
export function selectionsOppose(consensusSel: string | null, edgeSel: string | null): boolean;
