import { readFile, writeFile } from 'node:fs/promises';
import { applyPricingEdge, normalizePricingEdgeFeed } from './lib/pricing-edge.mjs';
import { attachBetexPicks, buildBetexBoard } from './lib/betex-board.mjs';
import { attachBetkingPicks, buildBetkingBoard, parseBetkingPayload } from './lib/betking.mjs';
import { rejectSrlMatches } from './lib/srl.mjs';
import { bookFeeds } from './lib/sportybet-book.mjs';

const consensusPath = 'public/data/consensus.json';
const edgePath = 'public/data/pricing-edge.json';
const snapshotPaths = process.argv.slice(2);

const feed = JSON.parse(await readFile(consensusPath, 'utf8'));
const edge = normalizePricingEdgeFeed(JSON.parse(await readFile(edgePath, 'utf8')));
const matches = rejectSrlMatches(applyPricingEdge(feed.matches || [], edge));

const fixtures = [];
const seen = new Set();
for (const path of snapshotPaths) {
  const parsed = parseBetkingPayload(JSON.parse(await readFile(path, 'utf8')));
  for (const fixture of parsed) {
    const key = fixture.id || `${fixture.home}|${fixture.away}|${fixture.kickoff}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fixtures.push(fixture);
  }
}

const betexBoard = buildBetexBoard(edge, matches);
const betKingBoard = buildBetkingBoard(fixtures.length ? fixtures : previousFixtures(feed), matches);
const nextMatches = attachBetkingPicks(attachBetexPicks(matches, betexBoard), betKingBoard);
const bookedFeeds = await bookFeeds(nextMatches, {
  region: 'gh',
  previous: feed.bookedFeeds || null,
});

feed.matches = nextMatches;
feed.matchedFixtures = nextMatches.length;
feed.betexBoard = betexBoard;
feed.betKingBoard = betKingBoard;
feed.bookedFeeds = bookedFeeds;
feed.fetchedAt = new Date().toISOString();
await writeFile(consensusPath, JSON.stringify(feed));

const srlMatches = nextMatches.filter((match) => /srl|simulated reality/i.test(`${match.home} ${match.away} ${match.league}`));
console.log(`Enriched ${nextMatches.length} matches · BetEX ${betexBoard.length} · BetKing ${betKingBoard.length} · SRL ${srlMatches.length}`);
console.log(`BetEX code ${bookedFeeds.betex?.code || 'none'} / ${bookedFeeds.betex?.legCount || 0}`);
console.log(`BetKing code ${bookedFeeds.betking?.code || 'none'} / ${bookedFeeds.betking?.legCount || 0}`);

function previousFixtures(feed) {
  return (feed.betKingBoard || []).map((row) => ({
    id: row.betkingId || row.id,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league,
    odds: row.betkingOdds || {},
    popular: row.popular,
  }));
}
