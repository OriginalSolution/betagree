import { pct } from './odds.mjs';

export function mapPick(value) {
  const text = String(value || '')
    .toLowerCase()
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/^(1|home|home win|1 - |equipo local|home \(1\))/.test(text) || text === '1') return { market: '1x2', pick: 'home' };
  if (/^(x|draw)\b/.test(text) || text === 'x') return { market: '1x2', pick: 'draw' };
  if (/^(2|away|away win|away team wins)$/.test(text) || text === '2') return { market: '1x2', pick: 'away' };
  if (/over\s*2\.5|o2\.5|\+2\.5/.test(text)) return { market: 'ou25', pick: 'over' };
  if (/under\s*2\.5|u2\.5/.test(text)) return { market: 'ou25', pick: 'under' };
  if (/btts yes|both teams to score|gg\b|goal\/goal/.test(text)) return { market: 'btts', pick: 'yes' };
  if (/btts no|no goal|ng\b/.test(text)) return { market: 'btts', pick: 'no' };
  if (/\b1x\b|home or draw|home team wins or draw/.test(text)) return { market: '1x2', pick: 'home' };
  if (/\bx2\b|away or draw|away team wins or draw/.test(text)) return { market: '1x2', pick: 'away' };
  if (/\b12\b|home or away/.test(text)) return { market: '1x2', pick: 'home' };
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
