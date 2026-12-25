import type { SportySelection } from './types';
import { isSrlMatch } from '../scripts/lib/srl';

export type SlipLeg = {
  id: string;
  matchId: string;
  home: string;
  away: string;
  league: string;
  kickoff: string;
  pick: string;
  opponent: string;
  market: string;
  marketLabel: string;
  label: string;
  odds: number;
  chance: number;
  agreement: number | null;
  sources: number;
  agreeing: number;
  booking?: SportySelection | null;
  badge?: string | null;
  oddsException?: { isException: true; odds: number; cap: 1.42; headline: string; reasons: string[] } | null;
};

const KEY = 'betagree-slip-v1';

export function loadSlip(): SlipLeg[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((row) => row?.id && Number(row.odds) > 1 && !isSrlMatch(row)) : [];
  } catch {
    return [];
  }
}

export function saveSlip(legs: SlipLeg[]) {
  try { localStorage.setItem(KEY, JSON.stringify(legs)); } catch { /* ignore quota */ }
}

export function addLeg(legs: SlipLeg[], next: SlipLeg) {
  if (isSrlMatch(next)) return legs;
  const without = legs.filter((row) => row.matchId !== next.matchId);
  return [...without, next];
}

export function removeLeg(legs: SlipLeg[], id: string) {
  return legs.filter((row) => row.id !== id && row.matchId !== id);
}

export function slipTotals(legs: SlipLeg[]) {
  const total = legs.reduce((n, row) => n * row.odds, 1);
  const chance = legs.reduce((n, row) => n * (row.chance > 1 ? row.chance / 100 : row.chance), 1);
  return {
    count: legs.length,
    total: legs.length ? total : 0,
    chance: legs.length ? chance : 0,
  };
}

export function slipShareText(legs: SlipLeg[], extra?: string | null) {
  const { total } = slipTotals(legs);
  return [
    'BetAgree custom slip',
    ...legs.map((row) => `${row.home} vs ${row.away} · ${row.marketLabel} · ${row.pick} @ ${row.odds.toFixed(2)} · ${row.agreeing}/${row.sources} sites agree`),
    `Total odds ${legs.length ? total.toFixed(2) : '0.00'}`,
    extra || null,
    'https://betagree.com',
  ].filter(Boolean).join('\n');
}

export function telegramShareUrl(text: string) {
  return `https://t.me/share/url?url=${encodeURIComponent('https://betagree.com')}&text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function sportyLegList(legs: SlipLeg[]) {
  return legs.map((row, i) => `${i + 1}. ${row.home} vs ${row.away} — ${row.label} @ ${row.odds.toFixed(2)} · ${row.agreeing}/${row.sources} sites agree`).join('\n');
}
