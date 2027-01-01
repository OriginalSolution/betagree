import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIER_MIN_SOURCES,
  agreementRatio,
  buildConsensusTierCatalog,
  buildConsensusTiers,
  chunkLegs,
  selectTierPick,
  tierForAgreement,
} from './consensus-tiers.mjs';

test('buckets agreement into 100/90/80/70/60 tiers and ignores thin 1/1 samples', () => {
  assert.equal(TIER_MIN_SOURCES, 3);
  assert.equal(agreementRatio({ agreeing: 9, sources: 10 }), 0.9);
  assert.equal(tierForAgreement(1), 100);
  assert.equal(tierForAgreement(0.9), 90);
  assert.equal(tierForAgreement(0.89), 80);
  assert.equal(tierForAgreement(0.8), 80);
  assert.equal(tierForAgreement(0.7), 70);
  assert.equal(tierForAgreement(0.6), 60);
  assert.equal(tierForAgreement(0.59), null);

  const thin = matchFixture('sr:match:thin', { agreeing: 1, sources: 1, agreement: 1 });
  assert.equal(selectTierPick(thin), null);
});

test('puts each match in only one tier using the best qualifying market', () => {
  const now = new Date('2027-01-01T08:00:00.000Z');
  const unanimous = matchFixture('sr:match:100', { agreeing: 8, sources: 8, agreement: 1, kickoff: '2027-01-01T18:00:00.000Z' });
  const ninety = matchFixture('sr:match:90', { agreeing: 9, sources: 10, agreement: 0.9, kickoff: '2027-01-01T19:00:00.000Z' });
  const eighty = matchFixture('sr:match:80', { agreeing: 8, sources: 10, agreement: 0.8, kickoff: '2027-01-01T20:00:00.000Z' });
  const tomorrow = matchFixture('sr:match:tmr', { agreeing: 6, sources: 6, agreement: 1, kickoff: '2027-01-02T18:00:00.000Z' });
  const built = buildConsensusTiers([unanimous, ninety, eighty, tomorrow], { now, dayScope: 'today' });

  assert.deepEqual(built.tiers.map((tier) => tier.id), [100, 90, 80]);
  assert.equal(built.tiers.find((tier) => tier.id === 100).legs[0].matchId, 'sr:match:100');
  assert.equal(built.combined.pickCount, 3);
  const ids = built.combined.legs.map((leg) => leg.matchId);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(built.combined.legs.map((leg) => leg.tier), [100, 90, 80]);
  assert.ok(built.tiers.every((tier) => tier.legs.every((leg) => String(leg.sitesAgree).includes('/'))));
});

test('splits oversized tier and combined slips at 50 legs', () => {
  const legs = Array.from({ length: 51 }, (_, index) => ({ matchId: `m${index}` }));
  const chunks = chunkLegs(legs, 50);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 50);
  assert.equal(chunks[1].length, 1);

  const now = new Date('2027-01-01T08:00:00.000Z');
  const matches = Array.from({ length: 51 }, (_, index) => matchFixture(`sr:match:${index + 1}`, {
    agreeing: 5,
    sources: 5,
    agreement: 1,
    kickoff: '2027-01-01T18:00:00.000Z',
  }));
  const catalog = buildConsensusTierCatalog(matches, { now, dayScope: 'today' });
  assert.equal(catalog['consensus-tier-100'].legs.length, 50);
  assert.equal(catalog['consensus-tier-100-2'].legs.length, 1);
  assert.equal(catalog['consensus-combined'].legs.length, 50);
  assert.equal(catalog['consensus-combined-2'].legs.length, 1);
});

function matchFixture(id, extra = {}) {
  const agreeing = extra.agreeing ?? 5;
  const sources = extra.sources ?? 5;
  const agreement = extra.agreement ?? agreeing / sources;
  return {
    id,
    home: extra.home || 'Alpha',
    away: extra.away || 'Beta',
    league: 'Test League',
    kickoff: extra.kickoff || '2027-01-01T18:00:00.000Z',
    odds: { homeWin: 1.35 },
    sourceCount: sources,
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreement,
        agreeing,
        sources,
        blendedPick: 0.72,
        sportyOdds: 1.35,
        booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
      },
    },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      agreement,
      agreeing,
      sources,
      blendedPick: 0.72,
      sportyOdds: 1.35,
      booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
    },
    selections: { '1x2': { outcomes: { home: { odds: 1.35 } } } },
  };
}
