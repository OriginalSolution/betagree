import { decodeHtml, fetchText } from '../lib/http.mjs';
import { pct } from '../lib/odds.mjs';

export const sourceId = 'vitibet';
export const meta = {
  id: 'vitibet',
  name: 'Vitibet',
  category: 'statistical model',
  weight: 1.1,
  sisterGroup: 'vitibet_vitisport',
};
export const pull = pullVitibet;


export async function pullVitibet() {
  const html = await fetchText('https://www.vitibet.com/index.php?clanek=quicktips&sekce=fotbal&lang=en', { timeoutMs: 22000 });
  const fixtures = parseVitibet(html);
  if (!fixtures.length) throw new Error('Vitibet returned no fixtures');
  return { source: sourceId, fixtures };
}

export function parseVitibet(html) {
  const rows = String(html).split(/class='livescore-match-row'/i).slice(1);
  const fixtures = [];
  for (const row of rows) {
    const teams = [...row.matchAll(/livescore-team-name'>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    if (teams.length < 2) continue;
    const kickoffRaw = row.match(/data-time='([^']+)'/)?.[1];
    const values = [...row.matchAll(/prob-head'>(1|X|2)<[\s\S]*?prob-val'>(\d+)%/g)];
    const map = Object.fromEntries(values.map((m) => [m[1], Number(m[2])]));
    const score = decodeHtml(row.match(/livescore-score-combined'[^>]*>([^<]+)/)?.[1] || '') || null;
    const tip = decodeHtml(row.match(/tip-indicator-circle'[^>]*>([^<]+)/)?.[1] || '');
    if (![map['1'], map.X, map['2']].every(Number.isFinite)) continue;
    const probs = normalize3(map['1'], map.X, map['2']);
    const pick = tip === '1' ? 'home' : tip === 'X' || tip === '0' ? 'draw' : tip === '2' ? 'away' : Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0];
    const markets = {
      '1x2': { pick, probability: probs[pick], probs, predictedScore: score },
    };
    if (score && /^\d+\s*-\s*\d+$/.test(score)) {
      const [hg, ag] = score.split('-').map((n) => Number(n.trim()));
      const over = hg + ag > 2.5;
      const btts = hg > 0 && ag > 0;
      markets.ou25 = { pick: over ? 'over' : 'under', probability: 0.6, probs: over ? { over: 0.6, under: 0.4 } : { over: 0.4, under: 0.6 }, predictedScore: score };
      markets.btts = { pick: btts ? 'yes' : 'no', probability: 0.6, probs: btts ? { yes: 0.6, no: 0.4 } : { yes: 0.4, no: 0.6 }, predictedScore: score };
    }
    fixtures.push({
      home: teams[0],
      away: teams[1],
      kickoff: kickoffRaw ? new Date(kickoffRaw).toISOString() : null,
      league: null,
      predictedScore: score,
      markets,
    });
  }
  return fixtures;
}

function normalize3(a, b, c) {
  const home = pct(a), draw = pct(b), away = pct(c);
  const sum = home + draw + away;
  return { home: home / sum, draw: draw / sum, away: away / sum };
}
