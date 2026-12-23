import { readFile, writeFile } from 'node:fs/promises';
import { collectSquadIntel } from './lib/squad-intel.mjs';
import { applySquadVerdicts } from './lib/squad-verdict.mjs';
import { bookFeed, buildFeedCatalog } from './lib/sportybet-book.mjs';
import { applyStreakDna, buildStreakBoard, summarizeStreaks } from './lib/streak-dna.mjs';

const path = 'public/data/consensus.json';
const feed = JSON.parse(await readFile(path, 'utf8'));
const streakMatches = (feed.matches || []).filter((match) => (match.streaks || []).length);
console.log(`Refreshing Form/News/FTS DNA for ${streakMatches.length} board streaks`);

const squad = await collectSquadIntel(streakMatches).catch((error) => {
  console.warn(`Squad intelligence skipped: ${error.message}`);
  return { matches: streakMatches, stats: { error: error.message }, cache: null };
});
const judgedStreaks = applySquadVerdicts(squad.matches);
const judgedById = new Map(judgedStreaks.map((row) => [row.id, row]));
const matches = applyStreakDna(
  (feed.matches || []).map((match) => judgedById.get(match.id) || match),
  { cache: squad.cache || null },
);
const streakBoard = buildStreakBoard(matches, [], { cache: squad.cache || null });
const streakStats = summarizeStreaks(streakBoard);

const catalog = buildFeedCatalog(matches);
const previous = feed.bookedFeeds || {};
const bookedFeeds = { ...previous };
for (const id of ['streaks-today', 'streaks-long-week', 'streaks']) {
  bookedFeeds[id] = await bookFeed(catalog[id], {
    region: 'gh',
    previous: previous[id] || previous.streaks || null,
  });
}

const next = {
  ...feed,
  fetchedAt: feed.fetchedAt,
  streakStats,
  streakBoard: streakBoard.map(slimStreakCard),
  bookedFeeds,
  matches: matches.map((match) => {
    const judged = judgedById.get(match.id);
    if (!judged) return match;
    return {
      ...match,
      formDna: match.formDna || judged.formDna || null,
      teamNews: match.teamNews || judged.teamNews || null,
      squadVerdict: match.squadVerdict || judged.squadVerdict || null,
      streakDna: match.streakDna,
      dateKey: match.dateKey,
      kickoffIso: match.kickoffIso,
      dateLabel: match.dateLabel,
      dateBucket: match.dateBucket,
    };
  }),
};

await writeFile(path, JSON.stringify(next));
console.log(JSON.stringify({
  streakStats,
  codes: {
    today: bookedFeeds['streaks-today'] && { code: bookedFeeds['streaks-today'].code, legs: bookedFeeds['streaks-today'].legCount, error: bookedFeeds['streaks-today'].error || null },
    longWeek: bookedFeeds['streaks-long-week'] && { code: bookedFeeds['streaks-long-week'].code, legs: bookedFeeds['streaks-long-week'].legCount, error: bookedFeeds['streaks-long-week'].error || null },
    all: bookedFeeds.streaks && { code: bookedFeeds.streaks.code, legs: bookedFeeds.streaks.legCount, error: bookedFeeds.streaks.error || null },
  },
}, null, 2));

function slimStreakCard(row) {
  const { markets, odds, top, formDna, teamNews, squadVerdict, ...rest } = row;
  return {
    ...rest,
    top: top
      ? {
          market: top.market,
          pick: top.pick,
          label: top.label,
          sportyOdds: top.sportyOdds ?? null,
          agreement: top.agreement ?? null,
          sources: top.sources ?? 0,
          booking: top.booking || null,
        }
      : null,
    formDna: formDna || null,
    teamNews: teamNews || null,
    squadVerdict: squadVerdict || null,
  };
}
