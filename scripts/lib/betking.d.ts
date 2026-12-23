export type BetkingFixture = {
  id: string;
  home: string;
  away: string;
  kickoff: string;
  league: string;
  odds: Record<string, number>;
  markets: Record<string, { pick: string; probability: number; probs: Record<string, number> }>;
  popular?: boolean;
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
  booking: { eventId: string; marketId: string; specifier: string | null; outcomeId: string } | null;
  excludeFromSlips: boolean;
  marketInvestigation?: {
    triggered: boolean;
    verdict: 'trap' | 'caution' | 'value';
    driver: string;
    headline: string;
    oddsSummary: string;
    reasons: string[];
    sourcesChecked: string[];
  } | null;
};

export function parseBetkingPayload(raw: unknown): BetkingFixture[];
export function buildBetkingBoard(fixtures: BetkingFixture[], matches: unknown[]): BetkingBoardRow[];
export function attachBetkingPicks<T>(matches: T[], board: BetkingBoardRow[]): T[];
export function betkingUrls(): string[];
