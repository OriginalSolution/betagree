import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accraDateKey,
  addDateKeyDays,
  bookedFeedIdForScope,
  dayScopeCounts,
  filterByDayScope,
  inDayScope,
  isLiveBookableKickoff,
  dayGroupLabel,
  groupRowsByAccraDay,
  marketDayFeedId,
  parseDayScope,
  readDayScopeFromSearch,
  resolveScopedBookedFeed,
  writeDayScopeSearch,
} from './day-scope.mjs';
import { buildFeedCatalog, selectFeedLegs } from './sportybet-book.mjs';

test('parses shareable day-scope values', () => {
  assert.equal(parseDayScope('today'), 'today');
  assert.equal(parseDayScope('Tomorrow'), 'tomorrow');
  assert.equal(parseDayScope('next-3'), 'next3');
  assert.equal(parseDayScope('all'), 'all');
  assert.equal(parseDayScope('nope'), null);
  assert.equal(readDayScopeFromSearch('?day=tomorrow'), 'tomorrow');
  assert.equal(writeDayScopeSearch('?foo=1', 'today'), '?foo=1&day=today');
});

test('uses the Africa/Accra calendar day around UTC midnight', () => {
  assert.equal(accraDateKey('2026-12-31T23:59:59.000Z'), '2026-12-31');
  assert.equal(accraDateKey('2027-01-01T00:00:00.000Z'), '2027-01-01');
  assert.equal(addDateKeyDays('2026-12-31', 1), '2027-01-01');

  const lateNewYearsEve = new Date('2026-12-31T23:50:00.000Z');
  assert.equal(inDayScope('2026-12-31T23:54:00.000Z', 'today', lateNewYearsEve), false);
  assert.equal(inDayScope('2026-12-31T23:58:00.000Z', 'today', lateNewYearsEve), true);
  assert.equal(inDayScope('2027-01-01T00:10:00.000Z', 'today', lateNewYearsEve), false);
  assert.equal(inDayScope('2027-01-01T00:10:00.000Z', 'tomorrow', lateNewYearsEve), true);
  assert.equal(inDayScope('2027-01-01T00:10:00.000Z', 'next3', lateNewYearsEve), true);

  const justAfterMidnight = new Date('2027-01-01T00:02:00.000Z');
  assert.equal(inDayScope('2026-12-31T23:50:00.000Z', 'today', justAfterMidnight), false);
  assert.equal(inDayScope('2027-01-01T00:20:00.000Z', 'today', justAfterMidnight), true);
  assert.equal(inDayScope('2027-01-02T00:00:00.000Z', 'today', justAfterMidnight), false);
  assert.equal(inDayScope('2027-01-02T00:00:00.000Z', 'tomorrow', justAfterMidnight), true);
  assert.equal(inDayScope('2027-01-03T12:00:00.000Z', 'next3', justAfterMidnight), true);
  assert.equal(inDayScope('2027-01-04T12:00:00.000Z', 'next3', justAfterMidnight), false);
});

test('excludes kicked-off and 5-minute cutoff matches from every booking scope', () => {
  const now = Date.parse('2026-12-25T18:00:00.000Z');
  assert.equal(isLiveBookableKickoff('2026-12-25T18:04:00.000Z', now), false);
  assert.equal(isLiveBookableKickoff('2026-12-25T18:06:00.000Z', now), true);
  const rows = [
    { id: 'old', kickoff: '2026-12-25T17:50:00.000Z' },
    { id: 'soon', kickoff: '2026-12-25T18:03:00.000Z' },
    { id: 'today', kickoff: '2026-12-25T19:00:00.000Z' },
    { id: 'tomorrow', kickoff: '2026-12-26T12:00:00.000Z' },
    { id: 'later', kickoff: '2026-12-28T12:00:00.000Z' },
  ];
  assert.deepEqual(filterByDayScope(rows, 'today', new Date(now)).map((row) => row.id), ['today']);
  assert.deepEqual(filterByDayScope(rows, 'tomorrow', new Date(now)).map((row) => row.id), ['tomorrow']);
  assert.deepEqual(filterByDayScope(rows, 'next3', new Date(now)).map((row) => row.id), ['today', 'tomorrow']);
  assert.deepEqual(filterByDayScope(rows, 'all', new Date(now)).map((row) => row.id), ['today', 'tomorrow', 'later']);
  assert.deepEqual(dayScopeCounts(rows, new Date(now)), { today: 1, tomorrow: 1, next3: 2, all: 3 });
});

test('does not pad a thin Today catalog with tomorrow matches', () => {
  const now = new Date('2026-12-25T10:00:00.000Z');
  const todayMatch = bookableMatch('sr:match:today', '2026-12-25T18:00:00.000Z');
  const tomorrowMatch = bookableMatch('sr:match:tomorrow', '2026-12-26T18:00:00.000Z');
  const catalog = buildFeedCatalog([todayMatch, tomorrowMatch], { now, dayScope: 'today' });
  assert.deepEqual(catalog.full.legs.map((leg) => leg.eventId), ['sr:match:today']);
  assert.equal(catalog.full.dayScope, 'today');
  assert.equal(catalog.full.date, '2026-12-25');
  assert.ok(catalog.full.legs.every((leg) => leg.day === '2026-12-25'));

  const tomorrowCatalog = buildFeedCatalog([todayMatch, tomorrowMatch], { now, dayScope: 'tomorrow' });
  assert.deepEqual(tomorrowCatalog.full.legs.map((leg) => leg.eventId), ['sr:match:tomorrow']);

  const emptyToday = buildFeedCatalog([tomorrowMatch], { now, dayScope: 'today' });
  assert.equal(emptyToday.full.legs.length, 0);
  assert.equal(selectFeedLegs([tomorrowMatch], { id: 'locks' }, { now, dayScope: 'today' }).length, 0);
});

test('groups picks by Accra day with Today, Tomorrow, then later date headers', () => {
  const now = new Date('2027-01-01T08:00:00.000Z');
  assert.equal(dayGroupLabel('2027-01-01', now), 'Today');
  assert.equal(dayGroupLabel('2027-01-02', now), 'Tomorrow');
  assert.match(dayGroupLabel('2027-01-03', now), /3 Jan/);
  const groups = groupRowsByAccraDay([
    { id: 'b', kickoff: '2027-01-02T18:00:00.000Z' },
    { id: 'a', kickoff: '2027-01-01T18:00:00.000Z' },
    { id: 'c', kickoff: '2027-01-03T15:00:00.000Z' },
  ], now);
  assert.deepEqual(groups.map((group) => group.label), ['Today', 'Tomorrow', 'Sun 3 Jan']);
  assert.equal(marketDayFeedId('market-1x2', '2027-01-01', now), 'market-1x2');
  assert.equal(marketDayFeedId('market-1x2', '2027-01-02', now), 'market-1x2-tomorrow');
  assert.equal(marketDayFeedId('market-1x2', '2027-01-03', now), 'market-1x2-day-2027-01-03');
});

test('maps booked feed ids onto scoped pipeline codes', () => {
  assert.equal(bookedFeedIdForScope('full', 'today'), 'full');
  assert.equal(bookedFeedIdForScope('full', 'tomorrow'), 'full-tomorrow');
  assert.equal(bookedFeedIdForScope('market-1x2', 'next3'), 'market-1x2-next3');
  assert.equal(bookedFeedIdForScope('streaks-today', 'tomorrow'), 'streaks-tomorrow');
  assert.equal(bookedFeedIdForScope('streaks-today', 'all'), 'streaks');
});

test('hides a mixed-day legacy booking code from the Today scope', () => {
  const now = new Date('2026-12-25T10:00:00.000Z');
  const mixed = {
    id: 'full',
    code: 'MIXED1',
    loadUrl: 'https://www.sportybet.com/gh/?shareCode=MIXED1',
    legs: [
      { eventId: 'sr:match:today', kickoff: '2026-12-25T18:00:00.000Z' },
      { eventId: 'sr:match:tomorrow', kickoff: '2026-12-26T18:00:00.000Z' },
    ],
  };
  const today = resolveScopedBookedFeed({ full: mixed }, 'full', 'today', now);
  assert.equal(today.code, null);
  assert.deepEqual(today.legs.map((leg) => leg.eventId), ['sr:match:today']);
  const all = resolveScopedBookedFeed({ full: mixed }, 'full', 'all', now);
  assert.equal(all.code, 'MIXED1');
  assert.equal(all.legs.length, 2);
});

function bookableMatch(id, kickoff) {
  return {
    id,
    home: 'Alpha',
    away: 'Beta',
    league: 'Test League',
    kickoff,
    odds: { homeWin: 1.35, draw: 3.6, awayWin: 4.8 },
    sourceCount: 4,
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreement: 0.86,
        agreeing: 5,
        sources: 6,
        blendedPick: 0.7,
        sportyOdds: 1.35,
        booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
      },
    },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      agreement: 0.86,
      agreeing: 5,
      sources: 6,
      blendedPick: 0.7,
      sportyOdds: 1.35,
      booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
    },
    selections: { '1x2': { outcomes: { home: { odds: 1.35 } } } },
  };
}
