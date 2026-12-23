const STOP_WORDS = new Set([
  'fc', 'cf', 'sc', 'ac', 'afc', 'cfc', 'sfc', 'fk', 'sk', 'bk', 'if', 'ff', 'nk', 'hk',
  'club', 'de', 'the', 'calcio', 'ud', 'cd', 'sd', 'rcd', 'rc', 'as', 'ss', 'us', 'sv',
  'tsv', 'vfb', 'vfl', 'fsv', 'bsc', 'women', 'w', 'reserves',
]);

const ALIASES = new Map(Object.entries({
  inter: 'internazionale',
  'inter milan': 'internazionale',
  internazionale: 'internazionale',
  'fc internazionale': 'internazionale',
  'man utd': 'manchester united',
  'man united': 'manchester united',
  'manchester utd': 'manchester united',
  'man city': 'manchester city',
  'manchester city': 'manchester city',
  'spurs': 'tottenham hotspur',
  tottenham: 'tottenham hotspur',
  'wolves': 'wolverhampton wanderers',
  wolverhampton: 'wolverhampton wanderers',
  'nottm forest': 'nottingham forest',
  'nott m forest': 'nottingham forest',
  'sheffield utd': 'sheffield united',
  'west brom': 'west bromwich albion',
  'west bromwich': 'west bromwich albion',
  'qpr': 'queens park rangers',
  'johor dt': 'johor darul tazim',
  'psg': 'paris saint germain',
  'paris sg': 'paris saint germain',
  'paris saint-germain': 'paris saint germain',
  'atletico madrid': 'atletico madrid',
  'atletico de madrid': 'atletico madrid',
  'ath madrid': 'atletico madrid',
  'athletic bilbao': 'athletic club',
  'athletic club bilbao': 'athletic club',
  'sporting lisbon': 'sporting cp',
  'sp lisbon': 'sporting cp',
  'sporting': 'sporting cp',
  'sp braga': 'braga',
  'sc braga': 'braga',
  'academico viseu': 'academico de viseu',
  'bayern': 'bayern munich',
  'bayern munchen': 'bayern munich',
  'dortmund': 'borussia dortmund',
  'gladbach': 'borussia monchengladbach',
  'monchengladbach': 'borussia monchengladbach',
  'leverkusen': 'bayer leverkusen',
  'rb leipzig': 'rasenballsport leipzig',
  'juve': 'juventus',
  'roma': 'as roma',
  'milan': 'ac milan',
  'napoli': 'ssc napoli',
  'porto': 'fc porto',
  'benfica': 'sl benfica',
  'ajax': 'afc ajax',
  'psv': 'psv eindhoven',
  'feyenoord': 'feyenoord rotterdam',
  'celtic': 'celtic',
  'rangers': 'rangers',
  'olympiakos': 'olympiacos',
  'red star': 'crvena zvezda',
  'crvena zvezda': 'crvena zvezda',
  'dinamo zagreb': 'gnk dinamo zagreb',
  'hearts': 'heart of midlothian',
  'heart of midlothian': 'heart of midlothian',
  'leeds': 'leeds united',
  'leicester': 'leicester city',
  'newcastle': 'newcastle united',
  'man utd': 'manchester united',
  'west ham': 'west ham united',
  'brighton': 'brighton hove albion',
  'brighton and hove albion': 'brighton hove albion',
  'notts county': 'notts county',
  'leyton orient': 'leyton orient',
  'mansfield': 'mansfield town',
  'estoril': 'estoril praia',
  'sporting cp': 'sporting cp',
  'luton': 'luton town',
  'brighton': 'brighton hove albion',
  'sunderland': 'sunderland',
  'bournemouth': 'afc bournemouth',
  'nottingham forest': 'nottingham forest',
}));

export function stripAccents(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '');
}

export function normalizeTeam(name) {
  let value = stripAccents(name)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!value) return '';
  if (ALIASES.has(value)) value = ALIASES.get(value);
  const tokens = value.split(' ').filter((token) => token && !STOP_WORDS.has(token));
  const collapsed = tokens.join(' ') || value;
  return ALIASES.get(collapsed) || collapsed;
}

export function tokenSet(name) {
  return new Set(normalizeTeam(name).split(' ').filter(Boolean));
}

export function diceCoefficient(a, b) {
  if (!a.size && !b.size) return 1;
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap++;
  return (2 * overlap) / (a.size + b.size);
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = i - 1;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = a[i - 1] === b[j - 1] ? last : Math.min(last, prev[j], prev[j - 1]) + 1;
      last = prev[j];
      prev[j] = next;
    }
  }
  return prev[b.length];
}

export function teamSimilarity(a, b) {
  const left = normalizeTeam(a);
  const right = normalizeTeam(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) {
    const shorter = Math.min(left.length, right.length);
    const longer = Math.max(left.length, right.length);
    if (shorter >= 4) return Math.max(0.86, shorter / longer);
  }
  const dice = diceCoefficient(tokenSet(left), tokenSet(right));
  const dist = levenshtein(left, right);
  const lev = 1 - dist / Math.max(left.length, right.length);
  return Math.max(dice, lev);
}

export function squadLevel(name) {
  const value = stripAccents(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!value) return 'senior';
  if (/\b(women|woman|ladies)\b/.test(value) || /(?:^|\s)w$/.test(value)) return 'women';
  const youth = value.match(/\bu\s?(\d{2})\b/);
  if (youth) return `u${youth[1]}`;
  if (/\breserves?\b/.test(value)) return 'reserves';
  return 'senior';
}

export function sameSquadLevel(homeA, awayA, homeB, awayB) {
  return squadLevel(homeA) === squadLevel(homeB) && squadLevel(awayA) === squadLevel(awayB);
}

export function fixtureSimilarity(homeA, awayA, homeB, awayB) {
  const direct = (teamSimilarity(homeA, homeB) + teamSimilarity(awayA, awayB)) / 2;
  const swapped = (teamSimilarity(homeA, awayB) + teamSimilarity(awayA, homeB)) / 2;
  return { score: Math.max(direct, swapped * 0.5), swapped: swapped > direct + 0.08 };
}

export function hoursApart(a, b) {
  const left = Date.parse(a);
  const right = Date.parse(b);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
  return Math.abs(left - right) / 36e5;
}

export function withinKickoffWindow(a, b, hours = 2) {
  const delta = hoursApart(a, b);
  return delta == null ? true : delta <= hours;
}
