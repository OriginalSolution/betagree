import type { MarketFilter, MarketId } from '../types';

export const MARKET_FILTERS: { id: MarketFilter; label: string }[] = [
  { id: 'all', label: 'Best picks' },
  { id: '1x2', label: '1X2' },
  { id: 'dc', label: 'Double Chance' },
  { id: 'dnb', label: 'Draw No Bet' },
  { id: 'ou15', label: 'O/U 1.5' },
  { id: 'ou25', label: 'O/U 2.5' },
  { id: 'ou35', label: 'O/U 3.5' },
  { id: 'btts', label: 'BTTS' },
  { id: 'ht', label: '1st Half' },
  { id: 'team', label: 'Team Goals' },
  { id: 'combos', label: 'Combos' },
  { id: 'betmines', label: 'BetMines × Consensus' },
];

export const FILTER_MARKETS: Record<MarketFilter, MarketId[]> = {
  all: ['1x2', 'dc', 'dnb', 'ou15', 'ou25', 'ou35', 'btts', 'ht1x2', 'htdc', 'htou05', 'htou15', 'homeOu05', 'homeOu15', 'awayOu05', 'awayOu15', 'combo1x2Btts', 'comboOu25Btts', 'combo1x2Ou25', 'comboDcBtts', 'comboDcOu15', 'comboDcOu25'],
  '1x2': ['1x2'],
  dc: ['dc'],
  dnb: ['dnb'],
  ou15: ['ou15'],
  ou25: ['ou25'],
  ou35: ['ou35'],
  btts: ['btts'],
  ht: ['ht1x2', 'htdc', 'htou05', 'htou15'],
  team: ['homeOu05', 'homeOu15', 'awayOu05', 'awayOu15'],
  combos: ['combo1x2Btts', 'comboOu25Btts', 'combo1x2Ou25', 'comboDcBtts', 'comboDcOu15', 'comboDcOu25'],
  betmines: ['1x2', 'dc', 'dnb', 'ou15', 'ou25', 'ou35', 'btts'],
};

export const CARD_MARKETS: { id: MarketId; label: string }[] = [
  { id: '1x2', label: '1X2' },
  { id: 'dc', label: 'DC' },
  { id: 'dnb', label: 'DNB' },
  { id: 'ou15', label: 'O1.5' },
  { id: 'ou25', label: 'O2.5' },
  { id: 'ou35', label: 'O3.5' },
  { id: 'btts', label: 'BTTS' },
  { id: 'ht1x2', label: 'HT 1X2' },
  { id: 'htdc', label: 'HT DC' },
  { id: 'htou05', label: 'HT 0.5' },
  { id: 'htou15', label: 'HT 1.5' },
  { id: 'homeOu05', label: 'Home 0.5' },
  { id: 'homeOu15', label: 'Home 1.5' },
  { id: 'awayOu05', label: 'Away 0.5' },
  { id: 'awayOu15', label: 'Away 1.5' },
  { id: 'combo1x2Btts', label: '1X2+BTTS' },
  { id: 'comboOu25Btts', label: 'O2.5+BTTS' },
  { id: 'combo1x2Ou25', label: '1X2+O2.5' },
  { id: 'comboDcBtts', label: 'DC+BTTS' },
  { id: 'comboDcOu15', label: 'DC+O1.5' },
  { id: 'comboDcOu25', label: 'DC+O2.5' },
];

export const MARKET_LABELS: Record<MarketId, string> = {
  '1x2': '1X2',
  dc: 'Double Chance',
  dnb: 'Draw No Bet',
  ou15: 'O/U 1.5',
  ou25: 'O/U 2.5',
  ou35: 'O/U 3.5',
  btts: 'BTTS',
  ht1x2: 'HT 1X2',
  htdc: 'HT DC',
  htou05: 'HT O/U 0.5',
  htou15: 'HT O/U 1.5',
  homeOu05: 'Home O/U 0.5',
  homeOu15: 'Home O/U 1.5',
  awayOu05: 'Away O/U 0.5',
  awayOu15: 'Away O/U 1.5',
  combo1x2Btts: '1X2 + BTTS',
  comboOu25Btts: 'O/U 2.5 + BTTS',
  combo1x2Ou25: '1X2 + O/U 2.5',
  comboDcBtts: 'DC + BTTS',
  comboDcOu15: 'DC + O/U 1.5',
  comboDcOu25: 'DC + O/U 2.5',
};

export const BOOK_VARIANT_PILLS = [
  { id: 'confidence' as const, label: 'Confidence' },
  { id: 'oddsAsc' as const, label: 'Odds ↑' },
  { id: 'oddsDesc' as const, label: 'Odds ↓' },
  { id: 'kickoff' as const, label: 'Kickoff' },
  { id: 'safe' as const, label: 'Safe' },
  { id: 'balanced' as const, label: 'Balanced' },
  { id: 'value' as const, label: 'Value' },
  { id: 'market' as const, label: 'Market' },
];

export const CODE_FEEDS: { id: string; label: string; variants: boolean }[] = [
  { id: 'full', label: 'Full feed', variants: true },
  { id: 'market-1x2', label: '1X2', variants: true },
  { id: 'market-dc', label: 'Double Chance', variants: true },
  { id: 'market-dnb', label: 'Draw No Bet', variants: true },
  { id: 'market-ou15', label: 'O/U 1.5', variants: true },
  { id: 'market-ou25', label: 'O/U 2.5', variants: true },
  { id: 'market-ou35', label: 'O/U 3.5', variants: true },
  { id: 'market-btts', label: 'BTTS', variants: true },
  { id: 'market-ht1x2', label: 'HT 1X2', variants: true },
  { id: 'market-htdc', label: 'HT DC', variants: true },
  { id: 'market-htou05', label: 'HT O/U 0.5', variants: true },
  { id: 'market-htou15', label: 'HT O/U 1.5', variants: true },
  { id: 'market-homeOu05', label: 'Home O/U 0.5', variants: true },
  { id: 'market-homeOu15', label: 'Home O/U 1.5', variants: true },
  { id: 'market-awayOu05', label: 'Away O/U 0.5', variants: true },
  { id: 'market-awayOu15', label: 'Away O/U 1.5', variants: true },
  { id: 'market-combo1x2Btts', label: '1X2+BTTS', variants: true },
  { id: 'market-comboOu25Btts', label: 'O2.5+BTTS', variants: true },
  { id: 'market-combo1x2Ou25', label: '1X2+O2.5', variants: true },
  { id: 'market-comboDcBtts', label: 'DC+BTTS', variants: true },
  { id: 'market-comboDcOu15', label: 'DC+O1.5', variants: true },
  { id: 'market-comboDcOu25', label: 'DC+O2.5', variants: true },
  { id: 'market-ht', label: '1st Half', variants: true },
  { id: 'market-team', label: 'Team Goals', variants: true },
  { id: 'market-combos', label: 'Combos', variants: true },
  { id: 'locks', label: 'Top Locks', variants: false },
  { id: 'value', label: 'Value Edge', variants: false },
  { id: 'steam', label: 'Steam', variants: false },
  { id: 'streaks-today', label: "Today's Streaks", variants: false },
  { id: 'streaks-long-week', label: 'Long Week Streaks', variants: false },
  { id: 'streaks', label: 'All Streaks', variants: false },
  { id: 'acca-safe', label: 'Safe acca', variants: false },
  { id: 'acca-balanced', label: 'Balanced acca', variants: false },
  { id: 'acca-upside', label: 'Upside acca', variants: false },
  { id: 'betex', label: 'BetEX', variants: true },
  { id: 'betex-slip', label: 'BetEX 8-leg', variants: false },
  { id: 'betking', label: 'BetKing', variants: true },
  { id: 'betmines-consensus-today', label: 'BetMines × Consensus Today', variants: false },
  { id: 'betmines-consensus-week', label: 'BetMines × Consensus Week', variants: false },
  { id: 'betmines-best-leagues-today', label: 'Best leagues Today', variants: false },
  { id: 'betmines-best-leagues-week', label: 'Best leagues Week', variants: false },
];

export function marketFeedId(market: MarketFilter) {
  if (market === 'betmines') return 'betmines-consensus-today';
  return market === 'all' ? 'full' : `market-${market}`;
}

export function marketFeedLabel(market: MarketFilter) {
  return MARKET_FILTERS.find((row) => row.id === market)?.label || 'Market';
}
