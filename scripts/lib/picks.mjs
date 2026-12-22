import { pct } from './odds.mjs';

export function mapPick(value) {
  const text = String(value || '')
    .toLowerCase()
    .replace(/&nbsp;/g, ' ')
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/^(1|home|home win|1 - |equipo local|home \(1\)|vitoria casa|vitória casa|casa)$/.test(text) || text === '1') {
    return { market: '1x2', pick: 'home' };
  }
  if (/^(x|draw|empate|pareggio|nil-nil)$/.test(text) || text === 'x') return { market: '1x2', pick: 'draw' };
  if (/^(2|away|away win|away team wins|vitoria fora|vitória fora|fora)$/.test(text) || text === '2') {
    return { market: '1x2', pick: 'away' };
  }
  if (/over\s*1\.5|o1\.5|\+1\.5|\bo\s*1\.5/.test(text)) return { market: 'ou15', pick: 'over' };
  if (/under\s*1\.5|u1\.5|\bu\s*1\.5/.test(text)) return { market: 'ou15', pick: 'under' };
  if (/over\s*3\.5|o3\.5|\+3\.5|\bo\s*3\.5/.test(text)) return { market: 'ou35', pick: 'over' };
  if (/under\s*3\.5|u3\.5|\bu\s*3\.5/.test(text)) return { market: 'ou35', pick: 'under' };
  if (/over\s*2\.5|o2\.5|\+2\.5|\bov\s*2\.5|\bo\s*2\.5|mais de 2\.5|más de 2\.5|plus de 2\.5/.test(text)) {
    return { market: 'ou25', pick: 'over' };
  }
  if (/under\s*2\.5|u2\.5|\bun\s*2\.5|\bu\s*2\.5|menos de 2\.5|moins de 2\.5/.test(text)) {
    return { market: 'ou25', pick: 'under' };
  }
  if (/draw no bet|\bdnb\b/.test(text) && /home|1\b/.test(text)) return { market: 'dnb', pick: 'home' };
  if (/draw no bet|\bdnb\b/.test(text) && /away|2\b/.test(text)) return { market: 'dnb', pick: 'away' };
  if (/1st half|first half|half[- ]time/.test(text) && /home/.test(text) && !/draw/.test(text)) return { market: 'ht1x2', pick: 'home' };
  if (/1st half|first half|half[- ]time/.test(text) && /away/.test(text) && !/draw/.test(text)) return { market: 'ht1x2', pick: 'away' };
  if (/1st half|first half|half[- ]time/.test(text) && /draw/.test(text)) return { market: 'ht1x2', pick: 'draw' };
  if (/btts\s*no|both teams to score\s*-?\s*no|no goal|\bng\b|no gol|ambas marcam:\s*n[aã]o/.test(text)) {
    return { market: 'btts', pick: 'no' };
  }
  if (/btts\s*-?\s*yes|both teams to score|\bgg\b|goal\/goal|gol\/gol|ambas marcam(?!:\s*n)/.test(text)) {
    return { market: 'btts', pick: 'yes' };
  }
  if (/\b1x\b|home or draw|home team wins or draw|home win or draw|casa ou empate/.test(text)) {
    return { market: 'dc', pick: 'dc1x' };
  }
  if (/\bx2\b|away or draw|away team wins or draw|fora ou empate/.test(text)) {
    return { market: 'dc', pick: 'dcX2' };
  }
  if (/\b12\b|home or away/.test(text)) return { market: 'dc', pick: 'dc12' };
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
  const seen = new Set();
  return rows.filter((row) => {
    if (!row) return false;
    const key = `${row.home}|${row.away}|${row.kickoff || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseIso(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
