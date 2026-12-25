import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPreferredTop, isNgPick, preferredBestMarket } from './avoid-ng.mjs';
import { buildFeedCatalog } from './sportybet-book.mjs';
import { candidateLegs } from './slip.mjs';
import { isLockCandidate } from './locks.mjs';

function market(id, pick, extra = {}) {
  return {
    market: id,
    pick,
    label: extra.label || pick,
    agreement: extra.agreement ?? 0.8,
    sources: extra.sources ?? 6,
    agreeing: extra.agreeing ?? 5,
    blendedPick: extra.blendedPick ?? 0.62,
    sportyOdds: extra.sportyOdds ?? 1.7,
    valueEdge: extra.valueEdge ?? 0.04,
    booking: { eventId: extra.eventId || 'sr:match:ng', marketId: extra.marketId || '1', specifier: null, outcomeId: extra.outcomeId || '1' },
    ...extra,
  };
}

function ngMatch() {
  return {
    id: 'sr:match:ng',
    home: 'Alpha',
    away: 'Beta',
    league: 'Premier League',
    kickoff: '2099-12-26T18:00:00.000Z',
    odds: { homeWin: 1.72, draw: 3.6, awayWin: 4.8, bttsYes: 1.38, bttsNo: 1.85, over25: 1.95, dc1x: 1.28 },
    top: market('btts', 'no', { label: 'BTTS No', sportyOdds: 1.85, marketId: '29', outcomeId: '76', agreement: 0.92, sources: 8 }),
    markets: {
      '1x2': market('1x2', 'home', { label: 'Home win', sportyOdds: 1.72 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.28, marketId: '10', outcomeId: '9' }),
      ou25: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.95, marketId: '18', outcomeId: '12' }),
      btts: market('btts', 'no', { label: 'BTTS No', sportyOdds: 1.85, marketId: '29', outcomeId: '76', agreement: 0.92, sources: 8 }),
    },
  };
}

test('detects BTTS No / NG combo picks', () => {
  assert.equal(isNgPick({ market: 'btts', pick: 'no', label: 'BTTS No' }), true);
  assert.equal(isNgPick({ market: 'comboDcBtts', pick: 'hdNo', label: '1X & NG' }), true);
  assert.equal(isNgPick({ market: 'btts', pick: 'yes', label: 'BTTS Yes' }), false);
  assert.equal(isNgPick({ market: '1x2', pick: 'home', label: 'Home win' }), false);
});

test('BTTS market view and booking select BTTS Yes only', () => {
  const match = ngMatch();
  const catalog = buildFeedCatalog([match], { now: new Date('2026-12-23T00:00:00.000Z') });
  for (const [id, feed] of Object.entries(catalog)) {
    const groups = feed?.variants ? Object.values(feed.variants) : [feed];
    for (const group of groups) {
      for (const leg of group?.legs || []) {
        assert.equal(isNgPick(leg), false, `${id} booked an NG leg`);
        if (id === 'market-btts' || String(id).startsWith('market-btts')) {
          assert.equal(leg.pick, 'yes');
        }
      }
    }
  }
});

test('best-pick and multi-market selection avoid BTTS No when another market exists', () => {
  const match = ngMatch();
  const preferred = preferredBestMarket(match);
  assert.ok(preferred);
  assert.equal(isNgPick(preferred), false);
  assert.notEqual(preferred.pick, 'no');
  if (preferred.market === 'btts') assert.equal(preferred.pick, 'yes');
  assert.equal(applyPreferredTop(match).top.pick, preferred.pick);

  const catalog = buildFeedCatalog([match], { now: new Date('2026-12-23T00:00:00.000Z') });
  for (const variant of Object.values(catalog.full.variants || { market: catalog.full })) {
    for (const leg of variant.legs || []) {
      assert.notEqual(leg.market === 'btts' && leg.pick === 'no', true);
      assert.equal(isNgPick(leg), false);
    }
  }
  for (const id of ['acca-safe', 'acca-balanced', 'locks', 'value']) {
    for (const leg of catalog[id]?.legs || []) {
      assert.equal(isNgPick(leg), false);
    }
  }

  const bttsFeed = catalog['market-btts'];
  assert.ok((bttsFeed?.legs || []).length >= 1);
  for (const variant of Object.values(bttsFeed?.variants || { market: bttsFeed })) {
    for (const leg of variant.legs || []) {
      assert.equal(leg.market, 'btts');
      assert.equal(leg.pick, 'yes');
      assert.equal(isNgPick(leg), false);
    }
  }

  const comboMatch = {
    ...match,
    id: 'sr:match:combo',
    markets: {
      ...match.markets,
      combo1x2Btts: market('combo1x2Btts', 'homeNo', { label: 'Home & NG', sportyOdds: 2.4, marketId: '35', outcomeId: '80', eventId: 'sr:match:combo' }),
      combo1x2Ou25: market('combo1x2Ou25', 'homeOver', { label: 'Home & Over 2.5', sportyOdds: 2.1, marketId: '37', outcomeId: '796', eventId: 'sr:match:combo' }),
    },
  };
  const comboCatalog = buildFeedCatalog([comboMatch], { now: new Date('2026-12-23T00:00:00.000Z') });
  for (const leg of comboCatalog['market-combos']?.legs || []) {
    assert.equal(isNgPick(leg), false);
  }
  for (const leg of comboCatalog['market-combo1x2Btts']?.legs || []) {
    assert.equal(isNgPick(leg), false);
  }

  const safe = candidateLegs([match], 'safe');
  assert.ok(safe.every((leg) => !(leg.market === 'btts' && leg.pick === 'no')));
  assert.equal(isLockCandidate(match), true);
});
