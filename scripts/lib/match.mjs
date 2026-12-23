import { fixtureSimilarity, sameSquadLevel, withinKickoffWindow } from './normalize.mjs';

export function matchFixture(anchor, candidates, { threshold = 0.74, windowHours = 2 } = {}) {
  let best = null;
  for (const candidate of candidates || []) {
    if (!withinKickoffWindow(anchor.kickoff, candidate.kickoff, windowHours)) continue;
    if (!sameSquadLevel(anchor.home, anchor.away, candidate.home, candidate.away)) continue;
    const similarity = fixtureSimilarity(anchor.home, anchor.away, candidate.home, candidate.away);
    if (similarity.swapped) continue;
    if (similarity.score < threshold) continue;
    const kickoffPenalty = kickoffDistanceHours(anchor.kickoff, candidate.kickoff) ?? 0;
    const rank = similarity.score - kickoffPenalty * 0.02;
    if (!best || rank > best.rank) best = { candidate, score: similarity.score, rank };
  }
  return best;
}

export function attachSources(anchors, sourceFixtures, options) {
  return anchors.map((anchor) => {
    const matched = { ...anchor, sources: { ...(anchor.sources || {}) } };
    for (const [sourceId, fixtures] of Object.entries(sourceFixtures)) {
      const hit = matchFixture(anchor, fixtures, options);
      if (hit) matched.sources[sourceId] = { ...hit.candidate, matchScore: hit.score };
    }
    return matched;
  });
}

function kickoffDistanceHours(a, b) {
  const left = Date.parse(a);
  const right = Date.parse(b);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
  return Math.abs(left - right) / 36e5;
}

export function clusterFixtures(fixtures, options) {
  const clusters = [];
  for (const fixture of fixtures) {
    const hit = clusters.find((cluster) => matchFixture(cluster.anchor, [fixture], options));
    if (hit) hit.members.push(fixture);
    else clusters.push({ anchor: fixture, members: [fixture] });
  }
  return clusters;
}
