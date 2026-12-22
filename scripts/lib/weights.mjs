/** Per-source weights. Accuracy-based values can replace these later. */
export const SOURCE_WEIGHTS = {
  sportybet: 1.0,
  espn: 0.95,
  statarea: 1.1,
  zulubet: 1.05,
  nvtips: 1.0,
  footballpredictions: 1.0,
  vitibet: 1.1,
  olbg: 0.9,
  sportytrader: 1.0,
};

export const SOURCE_NAMES = {
  sportybet: 'SportyBet',
  espn: 'ESPN / DraftKings',
  statarea: 'Statarea',
  zulubet: 'ZuluBet',
  nvtips: 'NVtips',
  footballpredictions: 'FootballPredictions.ai',
  vitibet: 'Vitibet',
  olbg: 'OLBG',
  sportytrader: 'SportyTrader',
};

export function sourceWeight(id, weights = SOURCE_WEIGHTS) {
  const value = Number(weights[id]);
  return Number.isFinite(value) && value > 0 ? value : 1;
}
