const CUP_RE = /\b(cup|trophy|copa|coppa|coupe|pokal|kupasi|kupa|taca|taça|supercoppa|super cup|supercup|friendly|friendlies)\b/i;

export function isCupOrFriendly(name) {
  return CUP_RE.test(String(name || ''));
}

export function resultLetter(goalsFor, goalsAgainst) {
  if (goalsFor > goalsAgainst) return 'W';
  if (goalsFor < goalsAgainst) return 'L';
  return 'D';
}

export function emptyFormDna(source = null) {
  return {
    source,
    played: 0,
    last5: '',
    last10: '',
    wins5: 0,
    draws5: 0,
    losses5: 0,
    wins10: 0,
    ppg: null,
    gfPg: null,
    gaPg: null,
    ftsCount: 0,
    ftsRate: null,
    csCount: 0,
    csRate: null,
    home: emptySplit(),
    away: emptySplit(),
    sample: [],
  };
}

function emptySplit() {
  return { played: 0, last5: '', ppg: null, gfPg: null, gaPg: null, ftsCount: 0, ftsRate: null, csCount: 0, csRate: null };
}

export function computeFormDna(games, teamId, { source = '365scores', limit = 10 } = {}) {
  const rows = (games || [])
    .map((game) => normalizeResultGame(game, teamId))
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  if (!rows.length) return emptyFormDna(source);

  const recent = rows.slice(0, limit);
  const last5 = recent.slice(0, 5);
  const last10 = recent.slice(0, 10);
  const homeRows = rows.filter((row) => row.venue === 'home').slice(0, 10);
  const awayRows = rows.filter((row) => row.venue === 'away').slice(0, 10);

  return {
    source,
    played: recent.length,
    last5: last5.map((row) => row.result).join(''),
    last10: last10.map((row) => row.result).join(''),
    wins5: last5.filter((row) => row.result === 'W').length,
    draws5: last5.filter((row) => row.result === 'D').length,
    losses5: last5.filter((row) => row.result === 'L').length,
    wins10: last10.filter((row) => row.result === 'W').length,
    ppg: round2(points(last10) / last10.length),
    gfPg: round2(sum(last10, 'gf') / last10.length),
    gaPg: round2(sum(last10, 'ga') / last10.length),
    ftsCount: last10.filter((row) => row.gf === 0).length,
    ftsRate: round4(last10.filter((row) => row.gf === 0).length / last10.length),
    csCount: last10.filter((row) => row.ga === 0).length,
    csRate: round4(last10.filter((row) => row.ga === 0).length / last10.length),
    home: splitStats(homeRows),
    away: splitStats(awayRows),
    sample: last10.map((row) => ({
      kickoff: row.kickoff,
      competition: row.competition,
      venue: row.venue,
      gf: row.gf,
      ga: row.ga,
      result: row.result,
    })),
  };
}

export function formDnaFrom365Results(payload, teamId) {
  return computeFormDna(payload?.games || payload || [], teamId, { source: '365scores' });
}

export function formDnaFromEspnSchedule(payload, teamId) {
  const events = payload?.events || [];
  const games = events.map((event) => espnEventToGame(event)).filter(Boolean);
  return computeFormDna(games, teamId, { source: 'espn' });
}

export function formDnaLabel(dna) {
  if (!dna?.last5) return null;
  const fts = dna.ftsRate == null ? '—' : `${Math.round(dna.ftsRate * 100)}%`;
  return `${dna.last5} · FTS ${fts}`;
}

export function isHighFts(dna, threshold = 0.5) {
  return Boolean(dna && dna.played >= 4 && dna.ftsRate != null && dna.ftsRate >= threshold);
}

export function isLowFts(dna, threshold = 0.2) {
  return Boolean(dna && dna.played >= 4 && dna.ftsRate != null && dna.ftsRate <= threshold);
}

export function isStrongForm(dna) {
  return Boolean(dna && dna.played >= 4 && (dna.wins5 || 0) >= 3 && (dna.ppg || 0) >= 1.8 && isLowFts(dna, 0.2));
}

export function isColdForm(dna) {
  return Boolean(dna && dna.played >= 4 && (dna.wins5 || 0) <= 1 && (dna.ppg == null || dna.ppg <= 0.6));
}

function splitStats(rows) {
  if (!rows.length) return emptySplit();
  const last5 = rows.slice(0, 5);
  return {
    played: rows.length,
    last5: last5.map((row) => row.result).join(''),
    ppg: round2(points(rows) / rows.length),
    gfPg: round2(sum(rows, 'gf') / rows.length),
    gaPg: round2(sum(rows, 'ga') / rows.length),
    ftsCount: rows.filter((row) => row.gf === 0).length,
    ftsRate: round4(rows.filter((row) => row.gf === 0).length / rows.length),
    csCount: rows.filter((row) => row.ga === 0).length,
    csRate: round4(rows.filter((row) => row.ga === 0).length / rows.length),
  };
}

function normalizeResultGame(game, teamId) {
  if (!game) return null;
  const homeId = game.homeCompetitor?.id ?? game.homeId ?? game.home?.id;
  const awayId = game.awayCompetitor?.id ?? game.awayId ?? game.away?.id;
  const homeScore = scoreOf(game.homeCompetitor?.score ?? game.homeScore ?? game.home?.score);
  const awayScore = scoreOf(game.awayCompetitor?.score ?? game.awayScore ?? game.away?.score);
  if (homeScore == null || awayScore == null) return null;
  if (String(game.statusText || game.status || 'Ended').toLowerCase().includes('sched')) return null;
  const id = String(teamId);
  const isHome = String(homeId) === id;
  const isAway = String(awayId) === id;
  if (!isHome && !isAway) return null;
  const gf = isHome ? homeScore : awayScore;
  const ga = isHome ? awayScore : homeScore;
  return {
    kickoff: game.startTime || game.kickoff || game.date,
    competition: game.competitionDisplayName || game.league || game.competition || '',
    venue: isHome ? 'home' : 'away',
    gf,
    ga,
    result: resultLetter(gf, ga),
  };
}

function espnEventToGame(event) {
  const competitors = event?.competitions?.[0]?.competitors || [];
  const home = competitors.find((row) => row.homeAway === 'home') || competitors[0];
  const away = competitors.find((row) => row.homeAway === 'away') || competitors[1];
  if (!home || !away) return null;
  const homeScore = scoreOf(home.score?.value ?? home.score);
  const awayScore = scoreOf(away.score?.value ?? away.score);
  if (homeScore == null || awayScore == null) return null;
  const completed = event?.competitions?.[0]?.status?.type?.completed ?? event?.status?.type?.completed;
  if (completed === false) return null;
  return {
    startTime: event.date,
    competitionDisplayName: event.league?.name || event.competitions?.[0]?.altGameNote || '',
    statusText: 'Ended',
    homeCompetitor: { id: home.team?.id || home.id, score: homeScore },
    awayCompetitor: { id: away.team?.id || away.id, score: awayScore },
  };
}

function scoreOf(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function points(rows) {
  return rows.reduce((sum, row) => sum + (row.result === 'W' ? 3 : row.result === 'D' ? 1 : 0), 0);
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + (row[key] || 0), 0);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}
