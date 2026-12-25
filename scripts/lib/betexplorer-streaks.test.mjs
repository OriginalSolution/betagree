import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeStreakFixtures,
  parseBetExplorerKickoff,
  parseStreakPage,
} from '../adapters/betexplorer-streaks.mjs';
import { loadRegistry } from '../adapters/registry.mjs';
import { buildFeedCatalog, selectFeedLegs } from './sportybet-book.mjs';
import {
  accraDateLabel,
  applyStreakDna,
  evaluateStreakEligibility,
  streakDateMeta,
  summarizeStreaks,
} from './streak-dna.mjs';

const WINS_HTML = `
<table>
<tr><th>Team</th><th>W</th><th>Next match</th></tr>
<tr>
<td class="table-main__flag"><span><a href="/football/egypt/premier-league/" title="Egypt - Premier League 2026/2027"></a></span></td>
<td><a href="/football/team/pyramids/zyHMiDZ6/" class="list-events__item__title">Pyramids</a></td>
<td class="h-text-center">12</td>
<td title="23.12.2026 19:00"><a href="/football/egypt/premier-league/smouha-pyramids/QNSleYdn/">Smouha - <strong>Pyramids</strong></a></td>
<td class="table-main__odds" data-odd="6.42"></td>
<td class="table-main__odds" data-odd="3.53"></td>
<td class="table-main__odds" data-odd="1.53"></td>
</tr>
<tr>
<td><a class="list-events__item__title">Short</a></td>
<td class="h-text-center">2</td>
<td title="23.12.2026 19:00"><a><strong>Short</strong> - Other</a></td>
</tr>
</table>
`;

const OU_HTML = `
<div>Over/Under STREAKS - football</div>
<div>Overs in row</div>
<table>
<tr><th>Team</th><th title="Overs">O</th></tr>
<tr>
<td><a class="list-events__item__title">Barcelona</a></td>
<td class="h-text-center">16</td>
<td title="02.01.2027 21:00"><a>Espanyol - <strong>Barcelona</strong></a></td>
<td data-odd="1.32"></td>
<td data-odd="3.30"></td>
</tr>
</table>
<div>Unders in row</div>
<table>
<tr><th>Team</th><th title="Unders">U</th></tr>
<tr>
<td><a class="list-events__item__title">Getafe</a></td>
<td class="h-text-center">7</td>
<td title="03.01.2027 16:00"><a><strong>Getafe</strong> - Osasuna</a></td>
<td data-odd="2.40"></td>
<td data-odd="1.55"></td>
</tr>
</table>
`;

test('parses BetExplorer winning streak rows and maps away side', () => {
  const rows = parseStreakPage(WINS_HTML, 'wins');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].home, 'Smouha');
  assert.equal(rows[0].away, 'Pyramids');
  assert.equal(rows[0].kickoff, '2026-12-23T18:00:00.000Z');
  assert.equal(rows[0].streaks[0].label, 'Pyramids 12W streak');
  assert.equal(rows[0].streaks[0].side, 'away');
  assert.equal(rows[0].markets['1x2'].pick, 'away');
  assert.equal(rows[0].markets.dnb.pick, 'away');
  assert.equal(rows[0].markets.dc.pick, 'dcX2');
  assert.ok(rows[0].markets['1x2'].probs.away > 0.5);
});

test('filters short streaks and parses over/under tables', () => {
  const rows = parseStreakPage(OU_HTML, 'over-under');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].markets.ou25.pick, 'over');
  assert.equal(rows[0].streaks[0].label, 'Over 2.5 x16');
  assert.equal(rows[1].home, 'Getafe');
  assert.equal(rows[1].markets.ou25.pick, 'under');
  assert.equal(parseBetExplorerKickoff('03.01.2027 20:45'), '2027-01-03T19:45:00.000Z');
});

test('merges multiple streak tabs onto one fixture', () => {
  const merged = mergeStreakFixtures([
    ...parseStreakPage(WINS_HTML, 'wins'),
    {
      home: 'Smouha',
      away: 'Pyramids',
      kickoff: '2026-12-23T18:00:00.000Z',
      markets: { ou25: { pick: 'over', probability: 0.62, probs: { over: 0.62, under: 0.38 } } },
      streaks: [{ team: 'Pyramids', side: 'away', type: 'over', count: 6, label: 'Over 2.5 x6' }],
      streakScore: 6,
    },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].streaks.length, 2);
  assert.ok(merged[0].markets['1x2']);
  assert.ok(merged[0].markets.ou25);
});

test('registers BetExplorer Streaks and books a dedicated streaks feed', async () => {
  const adapters = await loadRegistry();
  assert.ok(adapters.some((adapter) => adapter.id === 'betexplorer_streaks'));
  const match = streakMatch();
  const legs = selectFeedLegs([match], { id: 'streaks' }, { now: new Date('2026-12-23T12:00:00.000Z') });
  assert.equal(legs.length, 1);
  assert.equal(legs[0].pick, 'away');
  const catalog = buildFeedCatalog([match], { now: new Date('2026-12-23T12:00:00.000Z') });
  assert.ok(catalog.streaks);
  assert.equal(catalog.streaks.label, 'All Eligible Streaks');
  assert.ok(catalog['streaks-today']);
  assert.ok(catalog['streaks-long-week']);
});

test('normalizes Accra kickoff labels and today vs long-week buckets', () => {
  const now = new Date('2026-12-23T08:00:00.000Z');
  assert.equal(accraDateLabel('2026-12-23T19:45:00.000Z'), 'Wed 23 Dec · 19:45 GMT');
  assert.equal(streakDateMeta('2026-12-23T19:45:00.000Z', now).dateBucket, 'today');
  assert.equal(streakDateMeta('2026-12-23T19:45:00.000Z', now).dateKey, '2026-12-23');
  assert.equal(streakDateMeta('2026-12-30T18:00:00.000Z', now).dateBucket, 'longWeek');
  assert.equal(streakDateMeta('2027-01-08T18:00:00.000Z', now).dateBucket, 'later');
});

test('excludes streaks that fail Form, News, or FTS DNA and keeps flagged streaks bookable', () => {
  const now = new Date('2026-12-23T08:00:00.000Z');
  const cold = applyStreakDna([{
    ...streakMatch(),
    kickoff: '2026-12-23T19:00:00.000Z',
    formDna: {
      available: true,
      home: formSide({ last5: 'WWWDW', wins5: 4, ppg: 2.2, ftsRate: 0.1 }),
      away: formSide({ last5: 'LLLLD', wins5: 0, losses5: 4, ppg: 0.2, ftsRate: 0.7 }),
    },
    teamNews: { available: true, home: emptyNews(), away: emptyNews() },
    markets: {
      '1x2': { market: '1x2', pick: 'away', label: 'Away win', sportyOdds: 1.35, sources: 4, agreeing: 3, agreement: 0.8 },
    },
    odds: { awayWin: 1.35 },
  }], { now })[0];
  assert.equal(cold.streakDna.eligibility, 'excluded');
  assert.ok(cold.streakDna.dnaReasons.some((row) => /FTS|Cold/i.test(row)));
  assert.equal(selectFeedLegs([cold], { id: 'streaks' }).length, 0);

  const flagged = applyStreakDna([{
    ...streakMatch(),
    kickoff: '2026-12-26T18:00:00.000Z',
    formDna: {
      available: true,
      home: formSide({ last5: 'WDWLW', wins5: 3, ppg: 1.8, ftsRate: 0.2 }),
      away: formSide({ last5: 'WDLWW', wins5: 3, ppg: 1.7, ftsRate: 0.5 }),
    },
    teamNews: {
      available: true,
      home: emptyNews(),
      away: { ...emptyNews(), out: [{ name: 'A' }, { name: 'B' }], missingDefenders: 1 },
    },
  }], { now })[0];
  assert.equal(flagged.streakDna.eligibility, 'flagged');
  assert.equal(selectFeedLegs([flagged], { id: 'streaks' }).length, 1);
  assert.equal(selectFeedLegs([flagged], { id: 'streaks-today', streakWindow: 'today' }, { now }).length, 0);
  assert.equal(selectFeedLegs([flagged], { id: 'streaks-long-week', streakWindow: 'longWeek' }, { now }).length, 1);

  const verified = evaluateStreakEligibility({
    ...streakMatch(),
    formDna: {
      available: true,
      home: formSide({ last5: 'LDWWL', wins5: 2, ppg: 1.4, ftsRate: 0.3 }),
      away: formSide({ last5: 'WWWDW', wins5: 4, ppg: 2.4, ftsRate: 0.1 }),
    },
    teamNews: { available: true, home: emptyNews(), away: emptyNews() },
  }, { now });
  assert.equal(verified.eligibility, 'eligible');
  assert.ok(verified.dnaReasons.includes('Form & FTS verified'));
  const stats = summarizeStreaks([cold, flagged].map((row) => ({ ...row, ...row.streakDna })));
  assert.equal(stats.excluded, 1);
  assert.equal(stats.flagged, 1);
});

function formSide(partial) {
  return {
    source: '365scores',
    played: 10,
    last5: 'WWWDW',
    last10: 'WWWDWWDLWW',
    wins5: 4,
    draws5: 1,
    losses5: 0,
    wins10: 7,
    ppg: 2.2,
    gfPg: 1.8,
    gaPg: 0.8,
    ftsCount: 1,
    ftsRate: 0.1,
    csCount: 4,
    csRate: 0.4,
    home: { played: 5, last5: 'WWWDW', ppg: 2.4, gfPg: 2, gaPg: 0.6, ftsCount: 0, ftsRate: 0, csCount: 3, csRate: 0.6 },
    away: { played: 5, last5: 'WDLWW', ppg: 1.8, gfPg: 1.4, gaPg: 1, ftsCount: 1, ftsRate: 0.2, csCount: 1, csRate: 0.2 },
    ...partial,
  };
}

function emptyNews() {
  return {
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    xiStatus: 'confirmed',
    xi: [],
    rotation: { core: 10, kept: 9, rested: 1, ratio: 0.9 },
  };
}

function streakMatch() {
  return {
    id: 'sr:match:99',
    home: 'Smouha',
    away: 'Pyramids',
    league: 'Egypt',
    kickoff: '2026-12-23T19:00:00.000Z',
    streaks: [{ team: 'Pyramids', side: 'away', type: 'wins', count: 12, label: 'Pyramids 12W streak' }],
    streakScore: 12,
    streakPick: { market: '1x2', pick: 'away', label: 'Away win' },
    top: {
      market: '1x2',
      pick: 'away',
      label: 'Away win',
      agreement: 0.8,
      sources: 4,
      sportyOdds: 1.35,
      agreeing: 3,
      booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '3' },
    },
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'away',
        label: 'Away win',
        agreement: 0.8,
        sources: 4,
        agreeing: 3,
        sportyOdds: 1.35,
        booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '3' },
      },
      dc: {
        market: 'dc',
        pick: 'dcX2',
        label: 'Draw or Away',
        agreement: 0.8,
        sources: 4,
        agreeing: 3,
        sportyOdds: 1.28,
        booking: { eventId: 'sr:match:99', marketId: '10', specifier: null, outcomeId: '11' },
      },
    },
    odds: { awayWin: 1.35, dcX2: 1.28 },
    selections: {
      '1x2': { outcomes: { away: { odds: 1.35, outcomeId: '3' } } },
      dc: { marketId: '10', specifier: null, outcomes: { dcX2: { odds: 1.28, outcomeId: '11' } } },
    },
  };
}
