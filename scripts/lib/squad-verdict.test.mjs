import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFormDna, formDnaFrom365Results, isColdForm, isHighFts, isStrongForm } from './form-dna.mjs';
import { parse365Game, parseRotoWireLineups, parseSportsGamblerInjuries, regularsFromBaselines, rotationFromXi, teamNameScore } from './squad-intel.mjs';
import { applySquadVerdict, evaluateSquadVerdict, pickOddsBand } from './squad-verdict.mjs';
import { isLockCandidate } from './locks.mjs';
import { candidateLegs } from './slip.mjs';

function form(partial) {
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

function news(partial = {}) {
  return {
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    xiStatus: 'confirmed',
    xi: Array.from({ length: 11 }, (_, i) => ({ id: i + 1, name: `P${i + 1}` })),
    rotation: { core: 10, kept: 9, rested: 1, ratio: 0.9 },
    ...partial,
  };
}

function card(partial = {}) {
  return {
    id: 'sr:match:1',
    home: 'Alpha',
    away: 'Beta',
    league: 'Premier League',
    kickoff: '2026-12-23T18:00:00.000Z',
    odds: { homeWin: 1.5, draw: 4.2, awayWin: 6.1, dc1x: 1.22, dnbHome: 1.28, over25: 1.85, under25: 1.95, bttsYes: 1.8, bttsNo: 1.95 },
    top: { market: '1x2', pick: 'home', label: 'Home win', agreement: 0.84, sources: 4, agreeing: 4, sportyOdds: 1.5, valueEdge: 0.04 },
    markets: {},
    teamNews: { available: true, cup: false, home: news(), away: news() },
    formDna: { available: true, home: form(), away: form({ last5: 'WDWLW', wins5: 3, ftsRate: 0.2, ppg: 1.8 }) },
    ...partial,
  };
}

test('computes verified last-5/last-10 form, PPG, FTS and clean sheets', () => {
  const games = [
    result('2026-12-20', 1, 10, 2, 0),
    result('2026-12-13', 1, 11, 1, 1),
    result('2026-12-06', 12, 1, 0, 0),
    result('2026-11-29', 1, 13, 3, 1),
    result('2026-11-22', 14, 1, 2, 1),
    result('2026-11-15', 1, 15, 0, 1),
  ];
  const dna = computeFormDna(games, 1);
  assert.equal(dna.last5, 'WDDWL');
  assert.equal(dna.wins5, 2);
  assert.equal(dna.ftsCount, 2);
  assert.equal(dna.ftsRate, 0.3333);
  assert.equal(dna.csCount, 2);
  assert.equal(dna.home.played, 4);
  assert.equal(dna.away.played, 2);
  assert.ok(dna.ppg > 1);
  const fromPayload = formDnaFrom365Results({ games }, 1);
  assert.equal(fromPayload.last10, dna.last10);
});

test('classifies strong, cold, and high-FTS form DNA', () => {
  assert.equal(isStrongForm(form()), true);
  assert.equal(isColdForm(form({ last5: 'LLDLD', wins5: 0, ppg: 0.4, ftsRate: 0.6 })), true);
  assert.equal(isHighFts(form({ ftsRate: 0.6, ftsCount: 6 }), 0.5), true);
  assert.equal(pickOddsBand(1.5), 'short');
  assert.equal(pickOddsBand(2.1), 'mid');
  assert.equal(pickOddsBand(3.4), 'long');
});

test('confirms full-strength short favourites when form and odds align', () => {
  const verdict = evaluateSquadVerdict(card());
  assert.equal(verdict.verdict, 'confirm');
  assert.ok(verdict.confidenceDelta >= 4 && verdict.confidenceDelta <= 8);
  assert.match(verdict.badge, /Full Strength|Strong Form|Confirmed/);
});

test('flags cup rotation and key absences on aggressive odds', () => {
  const flagged = evaluateSquadVerdict(card({
    league: 'EFL Trophy',
    teamNews: {
      available: true,
      cup: true,
      home: news({
        xiStatus: 'predicted',
        rotation: { core: 10, kept: 7, rested: 3, ratio: 0.7 },
        out: [{ name: 'Keeper' }],
      }),
      away: news(),
    },
  }));
  assert.equal(flagged.verdict, 'flag');
  assert.match(flagged.badge, /Rotation Flag|Cup Rotation|Key Absences/);

  const absences = evaluateSquadVerdict(card({
    top: { market: '1x2', pick: 'home', label: 'Home win', agreement: 0.8, sources: 4, agreeing: 3, sportyOdds: 1.92, valueEdge: 0.03 },
    odds: { homeWin: 1.92, draw: 3.5, awayWin: 4.1, dc1x: 1.3 },
    teamNews: {
      available: true,
      cup: false,
      home: news({
        out: [{ name: 'CB1', position: 'Defender' }, { name: 'CB2', position: 'Defender' }],
        missingDefenders: 2,
        rotation: { core: 10, kept: 9, rested: 1, ratio: 0.9 },
      }),
      away: news(),
    },
    formDna: { available: true, home: form({ last5: 'WDWLW', wins5: 3, ppg: 1.7, ftsRate: 0.3 }), away: form() },
  }));
  assert.equal(absences.verdict, 'flag');
  assert.match(absences.badge, /Key Absences|2 Key Out/);
});

test('downgrades short fragile picks on heavy cup rotation or injury crisis', () => {
  const rotated = evaluateSquadVerdict(card({
    league: 'Turkiye Cup',
    teamNews: {
      available: true,
      cup: true,
      home: news({ rotation: { core: 9, kept: 4, rested: 5, ratio: 0.444 } }),
      away: news(),
    },
  }));
  assert.equal(rotated.verdict, 'downgrade');
  assert.ok(rotated.confidenceDelta <= -8);
  assert.equal(rotated.recommended?.market, 'dc');
  assert.equal(rotated.excludeFromLocks, true);
  assert.match(rotated.badge, /Downgraded → DC/);

  const injured = evaluateSquadVerdict(card({
    teamNews: {
      available: true,
      home: news({
        out: [{ name: 'Star', position: 'Attacker' }],
        suspended: [{ name: 'CB', position: 'Defender' }],
        missingDefenders: 2,
        missingAttackers: 2,
        topScorerOut: true,
      }),
      away: news(),
    },
  }));
  assert.equal(injured.verdict, 'downgrade');
  assert.equal(injured.excludeFromSlips, true);
});

test('does not downgrade a long-priced outsider solely for moderate absences', () => {
  const verdict = evaluateSquadVerdict(card({
    top: { market: '1x2', pick: 'away', label: 'Away win', agreement: 0.7, sources: 3, agreeing: 2, sportyOdds: 3.8, valueEdge: 0.05 },
    odds: { homeWin: 1.4, draw: 4.5, awayWin: 3.8, dcX2: 1.7 },
    teamNews: {
      available: true,
      home: news(),
      away: news({
        out: [{ name: 'Winger', position: 'Attacker' }],
        missingAttackers: 1,
        rotation: { core: 8, kept: 8, rested: 0, ratio: 1 },
      }),
    },
  }));
  assert.notEqual(verdict.verdict, 'downgrade');
});

test('uses verified FTS DNA to flag or downgrade scoring picks and confirm unders', () => {
  const highFts = form({ last5: 'LDLDL', wins5: 1, ppg: 0.8, ftsCount: 6, ftsRate: 0.6, csRate: 0.2 });
  const btts = evaluateSquadVerdict(card({
    top: { market: 'btts', pick: 'yes', label: 'BTTS Yes', agreement: 0.8, sources: 4, agreeing: 3, sportyOdds: 1.7, valueEdge: 0.02 },
    formDna: { available: true, home: highFts, away: form() },
  }));
  assert.equal(btts.verdict, 'downgrade');

  const under = evaluateSquadVerdict(card({
    top: { market: 'ou25', pick: 'under', label: 'Under 2.5', agreement: 0.78, sources: 3, agreeing: 3, sportyOdds: 1.9, valueEdge: 0.01 },
    formDna: { available: true, home: highFts, away: highFts },
    teamNews: { available: true, home: news({ rotation: null, xiStatus: null, xi: [] }), away: news({ rotation: null, xiStatus: null, xi: [] }) },
  }));
  assert.equal(under.verdict, 'confirm');
  assert.match(under.badge, /FTS DNA|Strong Form|Full Strength|Confirmed/);
});

test('downgrades cold-form short favourites and keeps them out of locks and safe slips', () => {
  const match = applySquadVerdict(card({
    formDna: {
      available: true,
      home: form({ last5: 'LLDLD', wins5: 0, ppg: 0.4, ftsRate: 0.5, ftsCount: 5 }),
      away: form(),
    },
  }));
  assert.equal(match.squadVerdict.verdict, 'downgrade');
  assert.equal(match.trap.alert, true);
  assert.equal(isLockCandidate(match), false);
  const legs = candidateLegs([{ ...match, top: { ...match.top, agreement: 0.86, sources: 3 } }], 'safe');
  assert.equal(legs.length, 0);
});

test('does not match unrelated clubs that only share a substring', () => {
  assert.ok(teamNameScore('LD Alajuelense', 'Lens') < 0.86);
  assert.ok(teamNameScore('Aston Villa', 'Aston Villa FC') >= 0.86);
  assert.ok(teamNameScore('Galatasaray Istanbul', 'Galatasaray') >= 0.86);
  assert.ok(teamNameScore('Lens', 'LD Alajuelense') < 0.86);
});

test('parses SportsGambler, RotoWire, and 365Scores squad payloads', () => {
  const sg = parseSportsGamblerInjuries(`
    <div class="injury-block">
      <h3 class="injuries-title" id="arsenal"><a href="/news/arsenal/">Arsenal</a></h3>
      <div class="inj-row"><div class="inj-container">
        <span class="inj-type injury-plus"></span>
        <span class="inj-player">Bukayo Saka</span>
        <span class="inj-position h-sm">F</span>
        <span class="inj-game h-sm">7</span>
        <span class="inj-goals h-sm">3</span>
        <span class="inj-assist h-sm">1</span>
        <span class="inj-info">Thigh</span>
        <span class="inj-return h-sm">2026-12-30</span>
      </div></div>
      <div class="inj-row"><div class="inj-container">
        <span class="inj-type redcard"></span>
        <span class="inj-player">William Saliba</span>
        <span class="inj-position h-sm">D</span>
        <span class="inj-game h-sm">12</span>
        <span class="inj-goals h-sm">1</span>
        <span class="inj-assist h-sm">-</span>
        <span class="inj-info">Red card (direct)</span>
        <span class="inj-return h-sm">2026-12-26</span>
      </div></div>
    </div>
  `);
  assert.equal(sg[0].team, 'Arsenal');
  assert.equal(sg[0].players[0].status, 'out');
  assert.equal(sg[0].players[1].status, 'suspended');
  assert.equal(sg[0].players[0].goals, 3);

  const rw = parseRotoWireLineups(`
    <div class="lineup__box">
      <div class="lineup__mteam is-home">Aston Villa <span class="lineup__wl"></span></div>
      <div class="lineup__mteam is-visit">Leeds United <span class="lineup__wl"></span></div>
      <ul class="lineup__list is-home">
        <li class="lineup__status is-expected"><h2>Aston Villa Predicted Lineup</h2></li>
        <li class="lineup__player"><div class="lineup__pos ">GK</div><a title="Zion Suzuki">Zion Suzuki</a></li>
        <li class="lineup__title is-middle">Injuries</li>
        <li class="lineup__player"><div class="lineup__pos ">D</div><a title="Victor Lindelof">V. Lindelof</a><span class="lineup__inj">OUT</span></li>
      </ul>
      <ul class="lineup__list is-visit">
        <li class="lineup__status is-expected"><h2>Leeds United Predicted Lineup</h2></li>
        <li class="lineup__player"><div class="lineup__pos ">FW</div><a title="Patrick Bamford">P. Bamford</a></li>
      </ul>
    </div>
  `);
  assert.equal(rw[0].home, 'Aston Villa');
  assert.equal(rw[0].homeXi[0].name, 'Zion Suzuki');
  assert.equal(rw[0].homeNews[0].status, 'out');

  const parsed = parse365Game({
    game: {
      id: 1,
      competitionDisplayName: 'Turkiye Cup',
      startTime: '2026-12-23T18:00:00+00:00',
      members: [{ id: 9, name: 'Osimhen' }, { id: 8, name: 'Regular' }],
      homeCompetitor: {
        id: 1,
        name: 'Galatasaray',
        lineups: {
          status: 'NotConfirmed',
          formation: '4-2-3-1',
          members: [
            { id: 8, status: 1, position: { name: 'Midfielder' } },
            { id: 9, status: 3, statusText: 'Missing', position: { name: 'Attacker' }, injury: { categoryId: 1, reason: 'Knee' } },
          ],
        },
      },
      awayCompetitor: { id: 2, name: 'Mus Spor', lineups: { status: 'NotConfirmed', members: [] } },
    },
  });
  assert.equal(parsed.home.missing[0].name, 'Osimhen');
  assert.equal(parsed.cup, true);

  const regulars = regularsFromBaselines([
    [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }],
    [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 4, name: 'D' }],
    [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }],
    [{ id: 1, name: 'A' }, { id: 5, name: 'E' }, { id: 3, name: 'C' }],
  ]);
  assert.ok(regulars.some((row) => row.name === 'A'));
  const rotation = rotationFromXi([{ id: 1, name: 'A' }, { id: 9, name: 'Z' }], regulars);
  assert.ok(rotation.rested >= 1);
});

function result(kickoff, homeId, awayId, homeScore, awayScore) {
  return {
    startTime: `${kickoff}T15:00:00+00:00`,
    statusText: 'Ended',
    competitionDisplayName: 'Premier League',
    homeCompetitor: { id: homeId, score: homeScore },
    awayCompetitor: { id: awayId, score: awayScore },
  };
}
