export type RiskProfileId = 'safe' | 'balanced' | 'upside';

export type SlipLeg = {
  matchId: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  market: string;
  pick: string;
  label: string;
  odds: number;
  agreement: number;
  sources: number;
  agreeing: number;
  blendedPick: number | null;
  valueEdge: number | null;
  score: number;
  booking?: { eventId: string; marketId: string; specifier: string | null; outcomeId: string } | null;
};

export type Slip = {
  profile: RiskProfileId | string;
  targetOdds: number;
  legs: SlipLeg[];
  combinedOdds: number | null;
  blendedWin: number | null;
  hitTarget: boolean;
};

export const RISK_PROFILES: Record<string, { id: string; label: string; minAgreement: number; minSources: number; requireEdge: boolean; maxOdds: number; minOdds: number }>;
export function candidateLegs(matches: unknown[], profileId?: string): SlipLeg[];
export function buildSlip(matches: unknown[], options?: { targetOdds?: number; profile?: string; excludeIds?: string[] }): Slip;
export function replaceLeg(slip: Slip, matches: unknown[], matchId: string): Slip;
export function removeLeg(slip: Slip, matchId: string): Slip;
export function summarizeSlip(legs: SlipLeg[], options?: { targetOdds?: number; profile?: string }): Slip;
