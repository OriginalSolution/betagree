import { mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  PIPELINE_ACCURACY_PATH,
  PIPELINE_CONSENSUS_PATH,
  PIPELINE_TRACK_LEDGER_PATH,
  assertSlimPayloads,
  buildConsensusBootFeed,
  compactPublishedFeeds,
  slimAccuracyState,
  slimTrackRecordFeed,
} from './lib/slim-feed.mjs';
import { gzipLength } from './lib/payload-budget.mjs';
import { buildAutomationMeta } from './lib/automation.mjs';

export async function publishFrontendFeeds({
  consensusPath = 'public/data/consensus.json',
  trackRecordPath = 'public/data/track-record.json',
  accuracyPath = 'public/data/accuracy.json',
} = {}) {
  await mkdir('public/data', { recursive: true });
  await mkdir('data', { recursive: true });

  const consensus = await readJson(PIPELINE_CONSENSUS_PATH) || await readJson(consensusPath);
  if (!consensus?.matches?.length) throw new Error('No consensus feed available to slim');

  if (!consensus.slim) {
    await writeFile(PIPELINE_CONSENSUS_PATH, JSON.stringify(consensus));
  }

  const before = {
    consensus: await fileSize(consensusPath),
    trackRecord: await fileSize(trackRecordPath),
    accuracy: await fileSize(accuracyPath),
  };

  consensus.automation = consensus.automation || buildAutomationMeta(consensus);
  const compacted = compactPublishedFeeds(consensus);
  const { boot, detail, markets, bookedFeeds } = compacted;
  if (compacted.dropped) {
    console.warn(`Compacted frontend feeds by dropping ${compacted.dropped} far-future/low-priority fixtures to stay inside payload budgets`);
  }
  const bootFeed = buildConsensusBootFeed(boot);
  assertSlimPayloads({ consensus: boot, bootFeed, detail, markets, bookedFeeds });

  await writeFile('public/data/consensus.json', JSON.stringify(boot));
  await writeFile('public/data/consensus-boot.json', JSON.stringify(bootFeed));
  await writeFile('public/data/consensus-detail.json', JSON.stringify(detail));
  await writeFile('public/data/consensus-markets.json', JSON.stringify(markets));
  await writeFile('public/data/booked-feeds.json', JSON.stringify(bookedFeeds));

  const track = await readJson(PIPELINE_TRACK_LEDGER_PATH) || await readJson(trackRecordPath);
  if (track) {
    if (!track.slim) await writeFile(PIPELINE_TRACK_LEDGER_PATH, JSON.stringify(track));
    const slimTrack = slimTrackRecordFeed(track);
    assertSlimPayloads({ trackRecord: slimTrack });
    await writeFile(trackRecordPath, JSON.stringify(slimTrack));
  }

  const accuracy = await readJson(PIPELINE_ACCURACY_PATH) || await readJson(accuracyPath);
  if (accuracy) {
    if (accuracy.pending) await writeFile(PIPELINE_ACCURACY_PATH, JSON.stringify(accuracy));
    const slimAccuracy = slimAccuracyState(accuracy);
    assertSlimPayloads({ accuracy: slimAccuracy });
    await writeFile(accuracyPath, JSON.stringify(slimAccuracy));
  }

  const after = {
    consensus: await fileSize('public/data/consensus.json'),
    bootFeed: await fileSize('public/data/consensus-boot.json'),
    detail: await fileSize('public/data/consensus-detail.json'),
    markets: await fileSize('public/data/consensus-markets.json'),
    booked: await fileSize('public/data/booked-feeds.json'),
    trackRecord: await fileSize(trackRecordPath),
    accuracy: await fileSize(accuracyPath),
  };

  console.log('Frontend payload sizes (before -> after):');
  console.log(`  consensus.json ${fmt(before.consensus)} -> ${fmt(after.consensus)} (gzip ${fmt(gzipLength(await readFile('public/data/consensus.json')))})`);
  console.log(`  consensus-boot.json ${fmt(after.bootFeed)} (gzip ${fmt(gzipLength(await readFile('public/data/consensus-boot.json')))})`);
  console.log(`  consensus-detail.json ${fmt(after.detail)}`);
  console.log(`  consensus-markets.json ${fmt(after.markets)}`);
  console.log(`  booked-feeds.json ${fmt(after.booked)}`);
  console.log(`  track-record.json ${fmt(before.trackRecord)} -> ${fmt(after.trackRecord)}`);
  console.log(`  accuracy.json ${fmt(before.accuracy)} -> ${fmt(after.accuracy)}`);
  return { boot, bootFeed, detail, markets, bookedFeeds, before, after, dropped: compacted.dropped };
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

async function fileSize(path) {
  try {
    return (await readFile(path)).length;
  } catch {
    return 0;
  }
}

function fmt(bytes) {
  return `${bytes} bytes`;
}

const isDirect = process.argv[1] && process.argv[1].endsWith('publish-frontend-feeds.mjs');
if (isDirect) {
  publishFrontendFeeds().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
