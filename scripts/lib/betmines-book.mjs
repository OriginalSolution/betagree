import { bookFeed } from './sportybet-book.mjs';
import { accraDateKey } from './streak-dna.mjs';
import { BETMINES_MAX_LEGS, BETMINES_TABS, bookableLegs, splitDayCodes } from './betmines.mjs';

export async function bookBetminesFeeds(boards, matches, { region = 'gh', previous = null, now = new Date() } = {}) {
  const booked = {};
  const jobs = catalogBetminesJobs(boards, matches, { now });
  for (const job of jobs) {
    booked[job.id] = await bookJob(job, { region, previous: previous?.[job.id] || null, now });
  }
  return booked;
}

export function catalogBetminesJobs(boards, matches, { now = new Date() } = {}) {
  const jobs = [];
  const todayKey = accraDateKey(now);
  const sections = [
    { id: 'consensus', label: 'BetMines × Consensus', board: boards?.consensusMarket },
    ...BETMINES_TABS.map((tab) => ({ id: tab.id, label: tab.label, board: boards?.tabs?.[tab.id] })),
  ];
  for (const section of sections) {
    const rows = section.board?.week || section.board?.rows || [];
    const todayRows = rows.filter((row) => row.dateKey === todayKey);
    jobs.push(...jobsForScope(section, 'today', todayRows, matches, todayKey));
    const weekDays = splitDayCodes(rows, { maxLegs: BETMINES_MAX_LEGS });
    const weekJobs = [];
    for (const day of weekDays) {
      const dayJobs = jobsForScope(section, day.dateKey, day.rows, matches, day.dateKey);
      jobs.push(...dayJobs);
      weekJobs.push(...dayJobs);
    }
    jobs.push({
      id: `betmines-${section.id}-week`,
      label: `${section.label} · This week`,
      maxLegs: BETMINES_MAX_LEGS,
      legs: bookableLegs(rows, matches).slice(0, BETMINES_MAX_LEGS),
      dateKey: todayKey,
    });
  }
  return jobs;
}

function jobsForScope(section, scope, rows, matches, dateKey) {
  const legs = bookableLegs(rows, matches);
  if (!legs.length) {
    return [{
      id: `betmines-${section.id}-${scope}`,
      label: `${section.label} · ${scope === 'today' ? 'Today' : dateKey}`,
      maxLegs: BETMINES_MAX_LEGS,
      legs: [],
      dateKey,
    }];
  }
  const jobs = [];
  for (let i = 0; i < legs.length; i += BETMINES_MAX_LEGS) {
    const chunk = legs.slice(i, i + BETMINES_MAX_LEGS);
    const part = Math.floor(i / BETMINES_MAX_LEGS) + 1;
    jobs.push({
      id: part === 1 ? `betmines-${section.id}-${scope}` : `betmines-${section.id}-${scope}-${part}`,
      label: `${section.label} · ${scope === 'today' ? 'Today' : dateKey}${part > 1 ? ` · slip ${part}` : ''}`,
      maxLegs: BETMINES_MAX_LEGS,
      legs: chunk,
      dateKey,
    });
  }
  return jobs;
}

async function bookJob(job, { region, previous, now }) {
  const booked = await bookFeed(job, { region, previous, now: now.getTime() });
  const extraSlips = [];
  for (const slip of job.slips || []) {
    extraSlips.push(await bookFeed(slip, { region, previous: previous?.slips?.find((row) => row.id === slip.id) || null, now: now.getTime() }));
  }
  return {
    ...booked,
    dateKey: job.dateKey || null,
    slips: extraSlips.length ? extraSlips : booked.slips,
  };
}
