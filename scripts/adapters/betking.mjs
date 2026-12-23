import { fetchRemote } from '../lib/remote.mjs';
import { fetchJson } from '../lib/http.mjs';
import { betkingUrls, parseBetkingPayload } from '../lib/betking.mjs';
import { rejectSrlMatches } from '../lib/srl.mjs';

export const sourceId = 'betking';
export const meta = {
  id: 'betking',
  name: 'BetKing',
  category: 'bookmaker',
  weight: 0.95,
  timeoutMs: 55000,
};
export const pull = pullBetking;

const HEADERS = {
  Accept: 'application/json,text/plain;q=0.8,*/*;q=0.5',
  Origin: 'https://www.betking.com',
  Referer: 'https://www.betking.com/',
};

export async function pullBetking() {
  const fixtures = [];
  const seen = new Set();
  const errors = [];
  for (const url of betkingUrls()) {
    try {
      const payload = await fetchBetking(url);
      for (const fixture of parseBetkingPayload(payload)) {
        const key = fixture.id || `${fixture.home}|${fixture.away}|${fixture.kickoff}`;
        if (seen.has(key)) continue;
        seen.add(key);
        fixtures.push(fixture);
      }
    } catch (error) {
      errors.push(`${url}: ${error.message}`);
    }
  }
  const clean = rejectSrlMatches(fixtures);
  if (!clean.length) throw new Error(errors.at(-1) || errors[0] || 'BetKing returned no football fixtures');
  return { source: sourceId, fixtures: clean, errors: errors.slice(0, 6) };
}

async function fetchBetking(url) {
  try {
    return await fetchJson(url, { timeoutMs: 12000, retries: 0, headers: HEADERS });
  } catch {
    const text = await fetchRemote(url, { timeoutMs: 15000, retries: 0, headers: HEADERS });
    return JSON.parse(text);
  }
}
