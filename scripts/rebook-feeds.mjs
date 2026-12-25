import { readFile, writeFile } from 'node:fs/promises';
import { bookFeeds } from './lib/sportybet-book.mjs';

const path = 'public/data/consensus.json';
const feed = JSON.parse(await readFile(path, 'utf8'));
if (!Array.isArray(feed.matches) || !feed.matches.length) {
  throw new Error('consensus.json has no matches to book');
}

if (feed.bookedFeeds && (!feed.bookedFeeds.full?.legs?.length) ) {
  try {
    const sidecar = JSON.parse(await readFile('public/data/booked-feeds.json', 'utf8'));
    const { hydrateBookedFeeds } = await import('./lib/hydrate-feed.mjs');
    feed.bookedFeeds = hydrateBookedFeeds(sidecar) || feed.bookedFeeds;
  } catch {
    // Slim boot feeds omit legs; booking still works from match markets.
  }
}

const bookedFeeds = await bookFeeds(feed.matches, {
  region: 'gh',
  previous: feed.bookedFeeds || null,
});

feed.bookedFeeds = bookedFeeds;
const { buildAutomationMeta } = await import('./lib/automation.mjs');
feed.automation = buildAutomationMeta(feed);
await writeFile(path, JSON.stringify(feed));

const slips = [];
for (const row of Object.values(bookedFeeds || {})) {
  if (row?.variants) slips.push(...Object.values(row.variants));
  else slips.push(row);
}
const booked = slips.filter((row) => row?.code);
console.log(`Rebooked ${booked.length}/${slips.length} SportyBet GH slips from ${feed.matches.length} fixtures`);
for (const row of booked.slice(0, 12)) {
  console.log(`${row.id}${row.variant ? `:${row.variant}` : ''}=${row.code}/${row.legCount}`);
}
