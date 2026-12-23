import { pct } from './odds.mjs';

export function mapPick(value) {
  const text = String(value || '')
    .toLowerCase()
    .replace(/&nbsp;/g, ' ')
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/^(1|home|home win|1 - |equipo local|home \(1\)|home\(1\)|home\(1|vitoria casa|vitória casa|casa|hweh|1hweh)$/.test(text) || text === '1') {
    return { market: '1x2', pick: 'home' };
  }
  if (/^(x|draw|empate|pareggio|nil-nil)$/.test(text) || text === 'x') return { market: '1x2', pick: 'draw' };
  if (/^(2|away|away win|away team wins|away\(2\)|away \(2\)|away\(2|vitoria fora|vitória fora|fora|aweh|2aweh)$/.test(text) || text === '2') {
    return { market: '1x2', pick: 'away' };
  }
  if (/\bhweh\b|home win either half/.test(text)) return { market: '1x2', pick: 'home' };
  if (/\baweh\b|away win either half/.test(text)) return { market: '1x2', pick: 'away' };
  if (/over\s*1\.5|o1\.5|\+1\.5|\bo\s*1\.5/.test(text)) return { market: 'ou15', pick: 'over' };
  if (/under\s*1\.5|u1\.5|\bu\s*1\.5/.test(text)) return { market: 'ou15', pick: 'under' };
  if (/over\s*3\.5|o3\.5|\+3\.5|\bo\s*3\.5/.test(text)) return { market: 'ou35', pick: 'over' };
  if (/under\s*3\.5|u3\.5|\bu\s*3\.5/.test(text)) return { market: 'ou35', pick: 'under' };
  if (/over\s*2\.5|o2\.5|\+2\.5|\bov\s*2\.5|\bo\s*2\.5|mais de 2\.5|más de 2\.5|plus de 2\.5|над\s*2\.5/.test(text)) {
    return { market: 'ou25', pick: 'over' };
  }
  if (/under\s*2\.5|u2\.5|\bun\s*2\.5|\bu\s*2\.5|menos de 2\.5|moins de 2\.5|под\s*2\.5/.test(text)) {
    return { market: 'ou25', pick: 'under' };
  }
  if (/dnb\s*\(?\s*1\)?|dnb\s*\(?\s*home\)?/.test(text) || ((/draw no bet|\bdnb\b/.test(text)) && /home|1\b/.test(text))) {
    return { market: 'dnb', pick: 'home' };
  }
  if (/dnb\s*\(?\s*2\)?|dnb\s*\(?\s*away\)?/.test(text) || ((/draw no bet|\bdnb\b/.test(text)) && /away|2\b/.test(text))) {
    return { market: 'dnb', pick: 'away' };
  }
  if (/1st half|first half|half[- ]time/.test(text) && /home/.test(text) && !/draw/.test(text)) return { market: 'ht1x2', pick: 'home' };
  if (/1st half|first half|half[- ]time/.test(text) && /away/.test(text) && !/draw/.test(text)) return { market: 'ht1x2', pick: 'away' };
  if (/1st half|first half|half[- ]time/.test(text) && /draw/.test(text)) return { market: 'ht1x2', pick: 'draw' };
  if (/btts\s*no|both teams to score\s*-?\s*no|no goal|\bng\b|no gol|ambas marcam:\s*n[aã]o/.test(text)) {
    return { market: 'btts', pick: 'no' };
  }
  if (/btts\s*-?\s*yes|both teams to score|\bgg\b|gg\/btts|goal\/goal|gol\/gol|ambas marcam(?!:\s*n)|отбелязват:\s*да/.test(text)) {
    return { market: 'btts', pick: 'yes' };
  }
  if (/отбелязват:\s*не/.test(text)) return { market: 'btts', pick: 'no' };
  if (/\b1x\b|home or draw|home team wins or draw|home win or draw|home win or away win\(12\)|casa ou empate/.test(text)) {
    return { market: 'dc', pick: 'dc1x' };
  }
  if (/\bx2\b|away or draw|away team wins or draw|fora ou empate/.test(text)) {
    return { market: 'dc', pick: 'dcX2' };
  }
  if (/^12$/.test(text) || /\b12\b(?!\.)/.test(text) && !/\d{1,2}\.\d{1,2}/.test(text) || /home or away|home win or away win/.test(text)) {
    return { market: 'dc', pick: 'dc12' };
  }
  if (/home\s*&\s*btts\s*no|home\s*&\s*under/.test(text)) return { market: '1x2', pick: 'home' };
  if (/away\s*&\s*btts\s*no|away\s*&\s*under/.test(text)) return { market: '1x2', pick: 'away' };
  if (/home\s*&\s*btts/.test(text)) return { market: 'combo1x2Btts', pick: 'homeYes' };
  if (/away\s*&\s*btts/.test(text)) return { market: 'combo1x2Btts', pick: 'awayYes' };
  if (/^(home win|home)$/.test(text)) return { market: '1x2', pick: 'home' };
  if (/^(away win|away)$/.test(text)) return { market: '1x2', pick: 'away' };
  if (/to win|win$/.test(text) && !/draw/.test(text)) return null;
  return null;
}

export function marketFromPick(value, probability = 0.58) {
  const mapped = mapPick(value);
  if (!mapped) return {};
  const p = Number(probability);
  return { [mapped.market]: { pick: mapped.pick, probability: Number.isFinite(p) ? (p > 1 ? p / 100 : p) : 0.58 } };
}

export function probs1x2(home, draw, away) {
  const values = [pct(home), pct(draw), pct(away)];
  if (values.some((value) => !Number.isFinite(value))) return null;
  const sum = values[0] + values[1] + values[2];
  if (!sum) return null;
  const probs = { home: values[0] / sum, draw: values[1] / sum, away: values[2] / sum };
  const pick = Object.entries(probs).sort((a, b) => b[1] - a[1])[0];
  return { pick: pick[0], probability: pick[1], probs };
}

export function fixture(home, away, kickoff, markets, extra = {}) {
  if (!home || !away || !markets || !Object.keys(markets).length) return null;
  return { home: home.trim(), away: away.trim(), kickoff: kickoff || null, markets, ...extra };
}

export function dedupeFixtures(rows) {
  const seen = new Map();
  const out = [];
  for (const row of rows) {
    if (!row) continue;
    const key = `${normalizeFixtureTeam(row.home)}|${normalizeFixtureTeam(row.away)}`;
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, row);
      out.push(row);
      continue;
    }
    existing.markets = { ...(row.markets || {}), ...(existing.markets || {}) };
    if (!existing.kickoff && row.kickoff) existing.kickoff = row.kickoff;
    if (!existing.league && row.league) existing.league = row.league;
  }
  return out;
}

function normalizeFixtureTeam(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function parseIso(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
