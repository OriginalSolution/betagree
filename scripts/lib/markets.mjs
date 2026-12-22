/** Shared football market catalog for SportyBet, consensus, grading, and booking. */

export const CORE_MARKETS = ['1x2', 'dc', 'ou25', 'btts'];

export const MARKET_GROUPS = {
  ht: ['ht1x2', 'htdc', 'htou05', 'htou15'],
  team: ['homeOu05', 'homeOu15', 'awayOu05', 'awayOu15'],
  combos: ['combo1x2Btts', 'comboOu25Btts', 'combo1x2Ou25', 'comboDcBtts', 'comboDcOu15', 'comboDcOu25'],
};

export const MARKETS = {
  '1x2': spec(['home', 'draw', 'away'], { home: 'Home win', draw: 'Draw', away: 'Away win' }, {
    odds: { home: 'homeWin', draw: 'draw', away: 'awayWin' },
    sporty: { marketId: '1', specifier: null, outcomes: { home: '1', draw: '2', away: '3' } },
    group: '1x2',
    core: true,
  }),
  dc: spec(['dc1x', 'dc12', 'dcX2'], { dc1x: 'Home or Draw', dc12: 'Home or Away', dcX2: 'Draw or Away' }, {
    odds: { dc1x: 'dc1x', dc12: 'dc12', dcX2: 'dcX2' },
    sporty: { marketId: '10', specifier: null, outcomes: { dc1x: '9', dc12: '10', dcX2: '11' } },
    overlapping: true,
    group: 'dc',
    core: true,
  }),
  dnb: spec(['home', 'away'], { home: 'Home DNB', away: 'Away DNB' }, {
    odds: { home: 'dnbHome', away: 'dnbAway' },
    sporty: { marketId: '11', specifier: null, outcomes: { home: '4', away: '5' } },
    group: 'dnb',
  }),
  ou15: ouSpec('1.5', 'over15', 'under15'),
  ou25: ouSpec('2.5', 'over25', 'under25', { core: true, group: 'ou25' }),
  ou35: ouSpec('3.5', 'over35', 'under35'),
  btts: spec(['yes', 'no'], { yes: 'BTTS Yes', no: 'BTTS No' }, {
    odds: { yes: 'bttsYes', no: 'bttsNo' },
    sporty: { marketId: '29', specifier: null, outcomes: { yes: '74', no: '76' } },
    group: 'btts',
    core: true,
  }),
  ht1x2: spec(['home', 'draw', 'away'], { home: 'HT Home', draw: 'HT Draw', away: 'HT Away' }, {
    odds: { home: 'htHome', draw: 'htDraw', away: 'htAway' },
    sporty: { marketId: '60', specifier: null, outcomes: { home: '1', draw: '2', away: '3' } },
    group: 'ht',
  }),
  htdc: spec(['dc1x', 'dc12', 'dcX2'], { dc1x: 'HT Home or Draw', dc12: 'HT Home or Away', dcX2: 'HT Draw or Away' }, {
    odds: { dc1x: 'htDc1x', dc12: 'htDc12', dcX2: 'htDcX2' },
    sporty: { marketId: '63', specifier: null, outcomes: { dc1x: '9', dc12: '10', dcX2: '11' } },
    overlapping: true,
    group: 'ht',
  }),
  htou05: htOuSpec('0.5', 'htOver05', 'htUnder05'),
  htou15: htOuSpec('1.5', 'htOver15', 'htUnder15'),
  homeOu05: teamOuSpec('home', '0.5', 'homeOver05', 'homeUnder05'),
  homeOu15: teamOuSpec('home', '1.5', 'homeOver15', 'homeUnder15'),
  awayOu05: teamOuSpec('away', '0.5', 'awayOver05', 'awayUnder05'),
  awayOu15: teamOuSpec('away', '1.5', 'awayOver15', 'awayUnder15'),
  combo1x2Btts: spec(
    ['homeYes', 'homeNo', 'drawYes', 'drawNo', 'awayYes', 'awayNo'],
    {
      homeYes: 'Home & BTTS',
      homeNo: 'Home & NG',
      drawYes: 'Draw & BTTS',
      drawNo: 'Draw & NG',
      awayYes: 'Away & BTTS',
      awayNo: 'Away & NG',
    },
    {
      odds: {
        homeYes: 'c1x2BttsHomeYes',
        homeNo: 'c1x2BttsHomeNo',
        drawYes: 'c1x2BttsDrawYes',
        drawNo: 'c1x2BttsDrawNo',
        awayYes: 'c1x2BttsAwayYes',
        awayNo: 'c1x2BttsAwayNo',
      },
      sporty: {
        marketId: '35',
        specifier: null,
        outcomes: { homeYes: '78', homeNo: '80', drawYes: '82', drawNo: '84', awayYes: '86', awayNo: '88' },
      },
      group: 'combos',
    },
  ),
  comboOu25Btts: spec(
    ['overYes', 'underYes', 'overNo', 'underNo'],
    { overYes: 'Over 2.5 & BTTS', underYes: 'Under 2.5 & BTTS', overNo: 'Over 2.5 & NG', underNo: 'Under 2.5 & NG' },
    {
      odds: { overYes: 'cOu25BttsOverYes', underYes: 'cOu25BttsUnderYes', overNo: 'cOu25BttsOverNo', underNo: 'cOu25BttsUnderNo' },
      sporty: { marketId: '36', specifier: 'total=2.5', outcomes: { overYes: '90', underYes: '92', overNo: '94', underNo: '96' } },
      group: 'combos',
    },
  ),
  combo1x2Ou25: spec(
    ['homeUnder', 'homeOver', 'drawUnder', 'drawOver', 'awayUnder', 'awayOver'],
    {
      homeUnder: 'Home & Under 2.5',
      homeOver: 'Home & Over 2.5',
      drawUnder: 'Draw & Under 2.5',
      drawOver: 'Draw & Over 2.5',
      awayUnder: 'Away & Under 2.5',
      awayOver: 'Away & Over 2.5',
    },
    {
      odds: {
        homeUnder: 'c1x2Ou25HomeUnder',
        homeOver: 'c1x2Ou25HomeOver',
        drawUnder: 'c1x2Ou25DrawUnder',
        drawOver: 'c1x2Ou25DrawOver',
        awayUnder: 'c1x2Ou25AwayUnder',
        awayOver: 'c1x2Ou25AwayOver',
      },
      sporty: {
        marketId: '37',
        specifier: 'total=2.5',
        outcomes: { homeUnder: '794', homeOver: '796', drawUnder: '798', drawOver: '800', awayUnder: '802', awayOver: '804' },
      },
      group: 'combos',
    },
  ),
  comboDcBtts: spec(
    ['hdYes', 'hdNo', 'haYes', 'haNo', 'daYes', 'daNo'],
    {
      hdYes: '1X & BTTS',
      hdNo: '1X & NG',
      haYes: '12 & BTTS',
      haNo: '12 & NG',
      daYes: 'X2 & BTTS',
      daNo: 'X2 & NG',
    },
    {
      odds: { hdYes: 'cDcBttsHdYes', hdNo: 'cDcBttsHdNo', haYes: 'cDcBttsHaYes', haNo: 'cDcBttsHaNo', daYes: 'cDcBttsDaYes', daNo: 'cDcBttsDaNo' },
      sporty: {
        marketId: '546',
        specifier: null,
        outcomes: { hdYes: '1718', hdNo: '1719', haYes: '1720', haNo: '1721', daYes: '1722', daNo: '1723' },
      },
      overlapping: true,
      group: 'combos',
    },
  ),
  comboDcOu15: dcOuSpec('1.5', '15'),
  comboDcOu25: dcOuSpec('2.5', '25'),
};

export const MARKET_IDS = Object.keys(MARKETS);

export const SPORTY_MARKET_IDS = [...new Set(MARKET_IDS.map((id) => MARKETS[id].sporty.marketId))];

export const SPORTY_BATCHES = [
  ['1', '10', '11', '18', '29', '60'],
  ['19', '20', '35', '36', '37', '63'],
  ['68', '546', '547'],
];

export const ODDS_KEYS = [...new Set(MARKET_IDS.flatMap((id) => Object.values(MARKETS[id].odds)))];

export const FILTERS = [
  { id: 'all', label: 'All / Top Locks', markets: CORE_MARKETS },
  { id: '1x2', label: '1X2', markets: ['1x2'] },
  { id: 'dc', label: 'Double Chance', markets: ['dc'] },
  { id: 'dnb', label: 'Draw No Bet', markets: ['dnb'] },
  { id: 'ou15', label: 'O/U 1.5', markets: ['ou15'] },
  { id: 'ou25', label: 'O/U 2.5', markets: ['ou25'] },
  { id: 'ou35', label: 'O/U 3.5', markets: ['ou35'] },
  { id: 'btts', label: 'BTTS', markets: ['btts'] },
  { id: 'ht', label: '1st Half', markets: MARKET_GROUPS.ht },
  { id: 'team', label: 'Team Goals', markets: MARKET_GROUPS.team },
  { id: 'combos', label: 'Combos', markets: MARKET_GROUPS.combos },
];

export function marketSpec(marketId) {
  return MARKETS[marketId] || null;
}

export function oddsKeyFor(marketId, pick) {
  return MARKETS[marketId]?.odds?.[pick] || null;
}

export function bookingSelection(match, marketId, pick) {
  const specRow = MARKETS[marketId];
  if (!specRow || !pick) return null;
  const stored = match?.selections?.[marketId]?.outcomes?.[pick];
  const eventId = match?.id && String(match.id).startsWith('sr:match:') ? match.id : match?.sportyEventId || null;
  const outcomeId = stored?.outcomeId || specRow.sporty.outcomes[pick] || match?.outcomeIds?.[specRow.odds[pick]] || null;
  if (!eventId || !outcomeId) return null;
  return {
    eventId,
    marketId: specRow.sporty.marketId,
    specifier: specRow.sporty.specifier,
    outcomeId: String(outcomeId),
  };
}

export function outcomeForMarket(marketId, score) {
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  const total = home + away;
  const btts = home > 0 && away > 0;
  if (marketId === '1x2' || marketId === 'ht1x2') return home > away ? 'home' : home < away ? 'away' : 'draw';
  if (marketId === 'dc' || marketId === 'htdc') return home > away ? 'dc1x' : home < away ? 'dcX2' : 'dc1x';
  if (marketId === 'dnb') return home === away ? null : home > away ? 'home' : 'away';
  if (marketId === 'ou15') return total > 1.5 ? 'over' : 'under';
  if (marketId === 'ou25') return total > 2.5 ? 'over' : 'under';
  if (marketId === 'ou35') return total > 3.5 ? 'over' : 'under';
  if (marketId === 'btts') return btts ? 'yes' : 'no';
  if (marketId === 'htou05' || marketId === 'htou15') return null;
  if (marketId === 'homeOu05') return home > 0.5 ? 'over' : 'under';
  if (marketId === 'homeOu15') return home > 1.5 ? 'over' : 'under';
  if (marketId === 'awayOu05') return away > 0.5 ? 'over' : 'under';
  if (marketId === 'awayOu15') return away > 1.5 ? 'over' : 'under';
  if (marketId === 'combo1x2Btts') {
    const side = home > away ? 'home' : home < away ? 'away' : 'draw';
    return `${side}${btts ? 'Yes' : 'No'}`;
  }
  if (marketId === 'comboOu25Btts') return `${total > 2.5 ? 'over' : 'under'}${btts ? 'Yes' : 'No'}`;
  if (marketId === 'combo1x2Ou25') {
    const side = home > away ? 'home' : home < away ? 'away' : 'draw';
    return `${side}${total > 2.5 ? 'Over' : 'Under'}`;
  }
  if (marketId === 'comboDcBtts') {
    if (home > away) return btts ? 'hdYes' : 'hdNo';
    if (home < away) return btts ? 'daYes' : 'daNo';
    return btts ? 'hdYes' : 'hdNo';
  }
  if (marketId === 'comboDcOu15' || marketId === 'comboDcOu25') {
    const line = marketId === 'comboDcOu15' ? 1.5 : 2.5;
    const ou = total > line ? 'Over' : 'Under';
    if (home >= away && away >= home) return `hd${ou}`;
    if (home > away) return `hd${ou}`;
    return `da${ou}`;
  }
  return null;
}

export function pickWins(marketId, pick, score) {
  const home = Number(score?.home);
  const away = Number(score?.away);
  if (!Number.isFinite(home) || !Number.isFinite(away) || !pick) return null;
  if (marketId === 'ht1x2' || marketId === 'htdc' || marketId === 'htou05' || marketId === 'htou15') return null;
  if (marketId === 'dc' || marketId === 'htdc') {
    if (pick === 'dc1x' || pick === '1X' || pick === '1x') return home >= away;
    if (pick === 'dcX2' || pick === 'X2' || pick === 'x2') return away >= home;
    if (pick === 'dc12' || pick === '12') return home !== away;
    return null;
  }
  if (marketId === 'dnb' && home === away) return null;
  if (marketId === 'comboDcBtts') {
    const btts = home > 0 && away > 0;
    if (pick === 'hdYes') return home >= away && btts;
    if (pick === 'hdNo') return home >= away && !btts;
    if (pick === 'haYes') return home !== away && btts;
    if (pick === 'haNo') return home !== away && !btts;
    if (pick === 'daYes') return away >= home && btts;
    if (pick === 'daNo') return away >= home && !btts;
    return null;
  }
  if (marketId === 'comboDcOu15' || marketId === 'comboDcOu25') {
    const line = marketId === 'comboDcOu15' ? 1.5 : 2.5;
    const over = home + away > line;
    if (pick === 'hdOver') return home >= away && over;
    if (pick === 'hdUnder') return home >= away && !over;
    if (pick === 'haOver') return home !== away && over;
    if (pick === 'haUnder') return home !== away && !over;
    if (pick === 'daOver') return away >= home && over;
    if (pick === 'daUnder') return away >= home && !over;
    return null;
  }
  const outcome = outcomeForMarket(marketId, score);
  return outcome == null ? null : pick === outcome;
}

export function marketCoverage(matches) {
  const total = matches.length;
  const counts = {};
  for (const marketId of MARKET_IDS) {
    const keys = Object.values(MARKETS[marketId].odds);
    counts[marketId] = matches.filter((match) => keys.every((key) => Number(match?.odds?.[key]) > 1)).length;
  }
  return { total, counts };
}

function spec(keys, labels, extra) {
  return { keys, labels, overlapping: false, core: false, ...extra };
}

function ouSpec(line, overKey, underKey, extra = {}) {
  return spec(['over', 'under'], { over: `Over ${line}`, under: `Under ${line}` }, {
    odds: { over: overKey, under: underKey },
    sporty: { marketId: '18', specifier: `total=${line}`, outcomes: { over: '12', under: '13' } },
    group: extra.group || `ou${line.replace('.', '')}`,
    core: Boolean(extra.core),
  });
}

function htOuSpec(line, overKey, underKey) {
  return spec(['over', 'under'], { over: `HT Over ${line}`, under: `HT Under ${line}` }, {
    odds: { over: overKey, under: underKey },
    sporty: { marketId: '68', specifier: `total=${line}`, outcomes: { over: '12', under: '13' } },
    group: 'ht',
  });
}

function teamOuSpec(side, line, overKey, underKey) {
  const title = side === 'home' ? 'Home' : 'Away';
  return spec(['over', 'under'], { over: `${title} Over ${line}`, under: `${title} Under ${line}` }, {
    odds: { over: overKey, under: underKey },
    sporty: { marketId: side === 'home' ? '19' : '20', specifier: `total=${line}`, outcomes: { over: '12', under: '13' } },
    group: 'team',
  });
}

function dcOuSpec(line, tag) {
  return spec(
    ['hdUnder', 'haUnder', 'daUnder', 'hdOver', 'haOver', 'daOver'],
    {
      hdUnder: `1X & Under ${line}`,
      haUnder: `12 & Under ${line}`,
      daUnder: `X2 & Under ${line}`,
      hdOver: `1X & Over ${line}`,
      haOver: `12 & Over ${line}`,
      daOver: `X2 & Over ${line}`,
    },
    {
      odds: {
        hdUnder: `cDcOu${tag}HdUnder`,
        haUnder: `cDcOu${tag}HaUnder`,
        daUnder: `cDcOu${tag}DaUnder`,
        hdOver: `cDcOu${tag}HdOver`,
        haOver: `cDcOu${tag}HaOver`,
        daOver: `cDcOu${tag}DaOver`,
      },
      sporty: {
        marketId: '547',
        specifier: `total=${line}`,
        outcomes: { hdUnder: '1724', haUnder: '1725', daUnder: '1726', hdOver: '1727', haOver: '1728', daOver: '1729' },
      },
      overlapping: true,
      group: 'combos',
    },
  );
}
