import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeStreakFixtures,
  parseBetExplorerKickoff,
  parseStreakPage,
} from '../adapters/betexplorer-streaks.mjs';
import { loadRegistry } from '../adapters/registry.mjs';
import { buildFeedCatalog, selectFeedLegs } from './sportybet-book.mjs';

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
  const legs = selectFeedLegs([match], { id: 'streaks' });
  assert.equal(legs.length, 1);
  assert.equal(legs[0].pick, 'away');
  const catalog = buildFeedCatalog([match], { now: new Date('2026-12-23T12:00:00.000Z') });
  assert.ok(catalog.streaks);
  assert.equal(catalog.streaks.label, 'BetExplorer Streaks');
});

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
      sportyOdds: 1.53,
      booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '3' },
    },
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'away',
        label: 'Away win',
        agreement: 0.8,
        sources: 4,
        sportyOdds: 1.53,
        booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '3' },
      },
    },
    odds: { awayWin: 1.53 },
    selections: { '1x2': { outcomes: { away: { odds: 1.53, outcomeId: '3' } } } },
  };
}
