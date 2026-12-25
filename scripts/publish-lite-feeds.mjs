import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildLiteFeeds, FEEDS_LITE_MAX_BYTES, HIGH_ODDS_INTEL_MAX_BYTES } from './lib/lite-feeds.mjs';
import { isNgPick } from './lib/avoid-ng.mjs';
import { isSrlMatch } from './lib/srl.mjs';

export async function publishLiteFeeds({ consensusPath = 'public/data/consensus.json' } = {}) {
  let consensus;
  try {
    consensus = JSON.parse(await readFile('data/consensus-pipeline.json', 'utf8'));
  } catch {
    consensus = JSON.parse(await readFile(consensusPath, 'utf8'));
  }
  const { feeds, intel } = buildLiteFeeds(consensus, { generatedAt: consensus.fetchedAt || new Date().toISOString() });
  assertClean(feeds, intel);
  await mkdir('public/data', { recursive: true });
  const feedsJson = JSON.stringify(feeds);
  const intelJson = JSON.stringify(intel);
  if (Buffer.byteLength(feedsJson) > FEEDS_LITE_MAX_BYTES) {
    throw new Error(`feeds-lite.json is ${Buffer.byteLength(feedsJson)} bytes; target is < ${FEEDS_LITE_MAX_BYTES}`);
  }
  if (Buffer.byteLength(intelJson) > HIGH_ODDS_INTEL_MAX_BYTES) {
    throw new Error(`high-odds-intel.json is ${Buffer.byteLength(intelJson)} bytes; target is < ${HIGH_ODDS_INTEL_MAX_BYTES}`);
  }
  await writeFile('public/data/feeds-lite.json', feedsJson);
  await writeFile('public/data/high-odds-intel.json', intelJson);
  console.log(`Wrote feeds-lite.json (${Buffer.byteLength(feedsJson)} bytes) and high-odds-intel.json (${Buffer.byteLength(intelJson)} bytes)`);
  return { feeds, intel };
}

function assertClean(feeds, intel) {
  const legs = [];
  for (const mode of Object.values(feeds.fullModes || {})) legs.push(...(mode.legs || []));
  for (const market of Object.values(feeds.markets || {})) {
    for (const mode of Object.values(market.modes || {})) legs.push(...(mode.legs || []));
  }
  for (const mode of Object.values(feeds.betex?.modes || {})) legs.push(...(mode.legs || []));
  legs.push(...(feeds.betex?.slip?.legs || []));
  for (const mode of Object.values(feeds.betking?.modes || {})) legs.push(...(mode.legs || []));
  legs.push(...(feeds.streaks?.today?.legs || []), ...(feeds.streaks?.longWeek?.legs || []));
  for (const leg of legs) {
    if (isSrlMatch(leg)) throw new Error(`SRL leg leaked into feeds-lite.json: ${leg.fixture}`);
    if (isNgPick({ market: leg.market, pick: leg.pick, label: leg.pick })) {
      throw new Error(`NG leg leaked into feeds-lite.json: ${leg.fixture} ${leg.pick}`);
    }
    if (Number(leg.odds) > 1.42 && !leg.oddsException?.isException) {
      throw new Error(`Undocumented >1.42 leg leaked into feeds-lite.json: ${leg.fixture} ${leg.odds}`);
    }
  }
  for (const item of intel.items || []) {
    if (isSrlMatch(item)) throw new Error(`SRL item leaked into high-odds-intel.json: ${item.fixture}`);
    if (isNgPick({ market: item.market, pick: item.pick, label: item.pick })) {
      throw new Error(`NG item leaked into high-odds-intel.json: ${item.fixture}`);
    }
  }
}

const isDirect = process.argv[1] && process.argv[1].endsWith('publish-lite-feeds.mjs');
if (isDirect) {
  publishLiteFeeds().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
