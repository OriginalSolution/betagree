import { readFile, writeFile } from 'node:fs/promises';
import { applyStandingRulesToFeed } from './lib/standing-rules.mjs';
import { buildFeedCatalog } from './lib/sportybet-book.mjs';
import { publishLiteFeeds } from './publish-lite-feeds.mjs';

const consensusPath = 'public/data/consensus.json';
const consensus = JSON.parse(await readFile(consensusPath, 'utf8'));
const ruled = applyStandingRulesToFeed(consensus);
const catalog = buildFeedCatalog(ruled.matches || []);
const previous = consensus.bookedFeeds || {};
const bookedFeeds = {};

for (const [id, feed] of Object.entries(catalog)) {
  const prior = previous[id] || null;
  if (feed.variants) {
    const variants = {};
    for (const [variantId, variant] of Object.entries(feed.variants)) {
      const priorVariant = prior?.variants?.[variantId] || (variantId === 'market' ? prior : null);
      variants[variantId] = reuseBooked(variant, priorVariant);
    }
    bookedFeeds[id] = { ...variants.market, id, label: feed.label, variants };
    continue;
  }
  bookedFeeds[id] = reuseBooked(feed, prior);
}

const next = {
  ...ruled,
  bookedFeeds,
};
await writeFile(consensusPath, JSON.stringify(next));
await publishLiteFeeds({ consensusPath });
console.log(`Applied standing rules to ${next.matches.length} matches and rebuilt booked catalogs`);

function reuseBooked(feed, prior) {
  const same = sameLegs(prior?.legs, feed.legs);
  return {
    ...(prior || {}),
    id: feed.id,
    variant: feed.variant,
    label: feed.label,
    sortLabel: feed.sortLabel || prior?.sortLabel || null,
    legs: feed.legs || [],
    legCount: (feed.legs || []).length,
    code: same ? prior?.code || null : null,
    loadUrl: same && prior?.code ? (prior.loadUrl || `https://www.sportybet.com/gh/?shareCode=${prior.code}`) : null,
    stale: !same,
    bookedAt: prior?.bookedAt || new Date().toISOString(),
    region: prior?.region || 'gh',
  };
}

function sameLegs(previousLegs, legs) {
  if (!Array.isArray(previousLegs) || !Array.isArray(legs) || previousLegs.length !== legs.length) return false;
  return previousLegs.every((leg, index) => (
    String(leg.eventId || leg.matchId) === String(legs[index].eventId || legs[index].matchId)
    && String(leg.marketId || '') === String(legs[index].marketId || '')
    && String(leg.outcomeId || '') === String(legs[index].outcomeId || '')
  ));
}
