import { readFile, writeFile } from 'node:fs/promises';
import {
  attachInvestigationToBoard,
  investigateHighOddsMatches,
  summarizeInvestigations,
} from './lib/high-odds-investigator.mjs';
import { isSrlMatch } from './lib/srl.mjs';
import { attachBetkingPicks } from './lib/betking.mjs';
import { applyPreferredTops } from './lib/avoid-ng.mjs';
import { bookFeeds } from './lib/sportybet-book.mjs';

const path = 'public/data/consensus.json';
const feed = JSON.parse(await readFile(path, 'utf8'));
if (!Array.isArray(feed.matches) || !feed.matches.length) {
  throw new Error('consensus.json has no matches to investigate');
}

const liveNews = !process.argv.includes('--no-live-news');
const started = Date.now();
const withBooks = attachBetkingPicks(feed.matches, feed.betKingBoard || []);
const investigated = await investigateHighOddsMatches(withBooks, { liveNews });
const matches = applyPreferredTops(investigated.matches.filter((match) => !isSrlMatch(match)));
feed.matches = matches;
feed.betexBoard = attachInvestigationToBoard(feed.betexBoard || [], matches);
feed.betKingBoard = attachInvestigationToBoard(feed.betKingBoard || [], matches);
feed.highOddsIntel = summarizeInvestigations(matches, { ms: Date.now() - started, liveNews });

if (!process.argv.includes('--skip-rebook')) {
  feed.bookedFeeds = await bookFeeds(matches, {
    region: 'gh',
    previous: feed.bookedFeeds || null,
  });
}

await writeFile(path, JSON.stringify(feed));

const stats = feed.highOddsIntel;
console.log(`Investigated ${stats.investigated} high-odds matches in ${stats.ms}ms`);
console.log(`Market Trap ${stats.trap} · Caution ${stats.caution} · Verified Value ${stats.value}`);
console.log(`SRL remaining: ${feed.matches.filter((match) => isSrlMatch(match)).length}`);

const examples = matches
  .filter((match) => match.marketInvestigation?.triggered)
  .sort((a, b) => verdictRank(a) - verdictRank(b) || (b.top?.sportyOdds || 0) - (a.top?.sportyOdds || 0));
for (const verdict of ['trap', 'caution', 'value']) {
  const row = examples.find((match) => match.marketInvestigation.verdict === verdict);
  if (!row) continue;
  const inv = row.marketInvestigation;
  console.log(`EXAMPLE ${verdict}: ${row.home} vs ${row.away} · ${row.top?.label} @ ${row.top?.sportyOdds}`);
  console.log(`  ${inv.headline} · ${inv.oddsSummary}`);
  for (const reason of inv.reasons || []) console.log(`  - ${reason}`);
}

function verdictRank(match) {
  const verdict = match.marketInvestigation?.verdict;
  if (verdict === 'trap') return 0;
  if (verdict === 'caution') return 1;
  return 2;
}
