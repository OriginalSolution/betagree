import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { loadRegistry, registryWeights } from './adapters/registry.mjs';
import {
  emptyAccuracy,
  gradePending,
  loadJsonState,
  mergePending,
  pendingFromMatches,
} from './lib/history.mjs';
import { pullFinishedResults } from './lib/results.mjs';
import { autoWeight } from './lib/signals.mjs';
import {
  PIPELINE_ACCURACY_PATH,
  PIPELINE_CONSENSUS_PATH,
  PIPELINE_TRACK_LEDGER_PATH,
  slimAccuracyState,
} from './lib/slim-feed.mjs';
import {
  buildTrackRecord,
  loadHistoricalConsensus,
  publicTrackRecord,
  snapshotMatches,
} from './lib/track-record.mjs';

const DAYS_BACK = Number(process.env.GRADE_DAYS_BACK || 4);

export async function gradeResults({ daysBack = DAYS_BACK } = {}) {
  const started = Date.now();
  const adapters = await loadRegistry();
  const baseWeights = registryWeights(adapters);
  const [previousTrack, previousAccuracy, consensus] = await Promise.all([
    loadPipelineOrPublic(PIPELINE_TRACK_LEDGER_PATH, 'public/data/track-record.json', 'track-record.json'),
    loadPipelineOrPublic(PIPELINE_ACCURACY_PATH, 'public/data/accuracy.json', 'accuracy.json'),
    loadPipelineOrPublic(PIPELINE_CONSENSUS_PATH, 'public/data/consensus.json', 'consensus.json'),
  ]);

  const finished = await pullFinishedResults({ daysBack });
  if (!finished.length) {
    throw new Error('Live ESPN/365Scores scoreboards returned no finished fixtures; refusing to write fabricated results');
  }
  console.log(
    `Scoreboards verified: ${finished.length} finished fixtures (ESPN ${finished.meta?.espn || 0}, 365Scores ${finished.meta?.scores365 || 0}) from ${finished.meta?.ok || 0}/${finished.meta?.requests || 0} ESPN requests`,
  );

  let accuracy = previousAccuracy && Array.isArray(previousAccuracy.pending) ? previousAccuracy : emptyAccuracy();
  accuracy = gradePending(
    {
      ...accuracy,
      pending: mergePending(accuracy.pending, pendingFromMatches(consensus?.matches || []), accuracy.gradedIds),
    },
    finished,
  );

  const historical = await loadHistoricalConsensus({ limit: 12 });
  const capturedAt = new Date().toISOString();
  const pendingIncoming = [
    ...snapshotMatches(consensus?.matches || [], { capturedAt }),
    ...historical.flatMap((feed) => snapshotMatches(feed.matches, { capturedAt: feed.fetchedAt || capturedAt })),
  ];

  const track = buildTrackRecord({
    previous: previousTrack,
    pendingIncoming,
    results: finished,
    registry: adapters,
    baseWeights,
    scoreboard: {
      source: 'espn+365scores',
      endpoint: 'https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard + https://webws.365scores.com/web/games/allscores/',
      finished: finished.length,
      requestsOk: finished.meta?.ok || 0,
      requestsFailed: finished.meta?.failed || 0,
      dates: finished.meta?.dates || [],
      verifiedAt: capturedAt,
      sample: finished.slice(0, 3).map((row) => ({
        id: row.id,
        home: row.home,
        away: row.away,
        score: row.score,
        kickoff: row.kickoff,
      })),
    },
  });

  const patched = patchConsensusWeights(consensus, track, accuracy, adapters, baseWeights);

  await mkdir('public/data', { recursive: true });
  await mkdir('data', { recursive: true });
  await writeFile(PIPELINE_TRACK_LEDGER_PATH, JSON.stringify(track));
  await writeFile(PIPELINE_ACCURACY_PATH, JSON.stringify(accuracy));
  await writeFile('public/data/track-record.json', JSON.stringify(publicTrackRecord(track)));
  await writeFile('public/data/accuracy.json', JSON.stringify(slimAccuracyState(accuracy)));
  if (patched) {
    await writeFile(PIPELINE_CONSENSUS_PATH, JSON.stringify(patched));
    await writeFile('public/data/consensus.json', JSON.stringify(patched));
  }

  const kpis = track.kpis.allTime;
  console.log(
    `Track record: ${track.kpis.settledConsensus} settled consensus picks, ${track.kpis.pendingConsensus} pending consensus, ${track.settledCount} settled rows, ${track.pendingCount} pending rows`,
  );
  console.log(
    `Consensus hit rate ${fmtPct(kpis.hitRate)} · win rate ${fmtPct(kpis.winRate)} · ROI ${fmtRoi(kpis.roi)} · streak ${kpis.streak.label}`,
  );
  console.log(
    `High-Odds verdicts: ${track.verdicts.map((row) => `${row.label} ${row.settled}`).join(', ') || 'none yet'}`,
  );
  console.log(`Graded in ${Date.now() - started}ms`);
  return { track, accuracy, finished };
}

function patchConsensusWeights(consensus, track, accuracy, adapters, baseWeights) {
  if (!consensus?.sources) return null;
  const sourceMap = Object.fromEntries((track.sources || []).map((row) => [row.id, row]));
  const sources = { ...consensus.sources };
  const weights = { ...(consensus.weights || {}) };
  for (const adapter of adapters) {
    const graded = sourceMap[adapter.id];
    const stats = accuracy.sources?.[adapter.id];
    const weight = autoWeight(baseWeights[adapter.id], stats || graded);
    weights[adapter.id] = weight;
    if (!sources[adapter.id]) continue;
    sources[adapter.id] = {
      ...sources[adapter.id],
      weight,
      baseWeight: baseWeights[adapter.id],
      graded: stats?.graded ?? graded?.graded ?? sources[adapter.id].graded ?? 0,
      hitRate: stats?.hitRate ?? graded?.hitRate ?? sources[adapter.id].hitRate ?? null,
    };
  }
  return {
    ...consensus,
    weights,
    sources,
    trackRecord: {
      updatedAt: track.updatedAt,
      pendingCount: track.pendingCount,
      settledCount: track.settledCount,
      settledConsensus: track.kpis.settledConsensus,
      pendingConsensus: track.kpis.pendingConsensus,
      hitRate: track.kpis.allTime.hitRate,
      roi: track.kpis.allTime.roi,
    },
  };
}

async function loadPipelineOrPublic(pipelinePath, publicPath, remoteName) {
  try {
    return JSON.parse(await readFile(pipelinePath, 'utf8'));
  } catch {
    return loadJsonState(publicPath, remoteName);
  }
}

function fmtPct(value) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

function fmtRoi(value) {
  return value == null ? '—' : `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;
}

const isDirect = process.argv[1] && process.argv[1].endsWith('grade-results.mjs');
if (isDirect) {
  gradeResults().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
