import { decodeHtml, fetchText } from '../lib/http.mjs';
import { pct } from '../lib/odds.mjs';

export const sourceId = 'nvtips';
export const meta = {
  id: 'nvtips',
  name: 'NVtips',
  category: 'statistical model',
  weight: 1.0,
};
export const pull = pullNvTips;


export async function pullNvTips({ days = 3 } = {}) {
  const fixtures = [];
  const errors = [];
  for (const date of upcomingIsoDates(days)) {
    const [year, month, day] = date.split('-');
    const urls = [
      `https://nvtips.com/?y=${year}&m=${Number(month)}&d=${Number(day)}`,
      date === upcomingIsoDates(1)[0] ? 'https://nvtips.com/' : null,
    ].filter(Boolean);
    for (const url of urls) {
      try {
        fixtures.push(...parseNvTips(await fetchText(url), date));
      } catch (error) {
        errors.push(error.message);
      }
    }
  }
  const unique = dedupe(fixtures);
  if (!unique.length) throw new Error(errors[0] || 'NVtips returned no fixtures');
  return { source: sourceId, fixtures: unique };
}

export function parseNvTips(html, date) {
  const rows = String(html).split(/class="nv-row"/i).slice(1);
  const fixtures = [];
  for (const row of rows) {
    const teams = [...row.matchAll(/nv-team-name">([^<]+)/g)].map((m) => decodeHtml(m[1]));
    if (teams.length < 2) continue;
    const time = row.match(/data-time="(\d{2}:\d{2})"/)?.[1] || row.match(/nv-cell-time">(\d{2}:\d{2})/)?.[1];
    const league = decodeHtml(`${row.match(/nv-country">([^<]+)/)?.[1] || ''} ${row.match(/nv-league">([^<]+)/)?.[1] || ''}`.trim());
    const labels = row.match(/nv-plabels"[\s\S]*?<span>(\d+)%<\/span><span>(\d+)%<\/span><span>(\d+)%<\/span>/);
    const tip = decodeHtml(row.match(/nv-tip[^"]*">([^<]+)/)?.[1] || '');
    const ouTitle = row.match(/Over\/Under 2.5:[^"]*O\/U 2.5 \(([\d.]+)\)/) || row.match(/nv-meter-label">O\/U 2.5 \(([\d.]+)\)/);
    const bttsTitle = row.match(/BTTS:\s*(Yes|No)/i);
    const predictedScore = decodeHtml(row.match(/nv-cell-score[\s\S]*?(\d+\s*-\s*\d+)/)?.[1] || '') || null;
    const markets = {};
    if (labels) {
      const probs = normalize3(labels[1], labels[2], labels[3]);
      markets['1x2'] = {
        pick: tip === '1' ? 'home' : tip === 'X' ? 'draw' : tip === '2' ? 'away' : Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0],
        probability: Math.max(probs.home, probs.draw, probs.away),
        probs,
        predictedScore,
      };
    }
    if (ouTitle) {
      const expected = Number(ouTitle[1]);
      const over = expected >= 2.5 ? Math.min(0.78, 0.5 + (expected - 2.5) * 0.18) : Math.max(0.22, 0.5 - (2.5 - expected) * 0.18);
      markets.ou25 = { pick: expected >= 2.5 ? 'over' : 'under', probability: expected >= 2.5 ? over : 1 - over, probs: { over, under: 1 - over } };
    }
    if (bttsTitle) {
      const yes = /yes/i.test(bttsTitle[1]);
      markets.btts = { pick: yes ? 'yes' : 'no', probability: 0.62, probs: yes ? { yes: 0.62, no: 0.38 } : { yes: 0.38, no: 0.62 } };
    }
    fixtures.push({
      home: teams[0],
      away: teams[1],
      kickoff: date && time ? new Date(`${date}T${time}:00Z`).toISOString() : null,
      league,
      predictedScore,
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

function upcomingIsoDates(days) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function dedupe(fixtures) {
  const seen = new Set();
  return fixtures.filter((row) => {
    const key = `${row.home}|${row.away}|${row.kickoff || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
