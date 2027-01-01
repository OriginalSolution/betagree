import type { ConsensusTierPick } from '../../scripts/lib/consensus-tiers';
import type { SlipLeg } from '../slip';

export function tierPickToLeg(pick: ConsensusTierPick): SlipLeg {
  return {
    id: `${pick.matchId}:${pick.market}:${pick.pick}`,
    matchId: pick.matchId,
    home: pick.home,
    away: pick.away,
    league: pick.league,
    kickoff: pick.kickoff,
    pick: pick.label || pick.pick,
    opponent: pick.away,
    market: pick.market,
    marketLabel: pick.label || pick.market,
    label: pick.label || pick.pick,
    odds: pick.odds,
    chance: Number(pick.blendedPick) > 1 ? Number(pick.blendedPick) / 100 : Number(pick.blendedPick || pick.agreement || 0),
    agreement: pick.agreement,
    sources: pick.sources,
    agreeing: pick.agreeing,
    booking: {
      eventId: pick.eventId,
      marketId: String(pick.marketId),
      specifier: pick.specifier ?? null,
      outcomeId: String(pick.outcomeId),
    },
    oddsException: pick.oddsException || null,
  };
}

export function tierShareText(title: string, legs: ConsensusTierPick[], codes: string[]) {
  const total = legs.reduce((product, leg) => product * (Number(leg.odds) || 1), 1);
  return [
    `BetAgree ${title}`,
    ...legs.map((leg) => `${leg.home} vs ${leg.away} · ${leg.label} @ ${Number(leg.odds).toFixed(2)} · ${leg.agreeing}/${leg.sources} sites`),
    `Total odds ${legs.length ? total.toFixed(2) : '0.00'}`,
    codes.length ? `SportyBet ${codes.join(' · ')}` : null,
    'https://betagree.com',
  ].filter(Boolean).join('\n');
}
