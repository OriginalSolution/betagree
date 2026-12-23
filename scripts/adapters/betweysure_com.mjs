import { fetchText } from '../lib/http.mjs';
import { parseBetweysureFixed } from '../lib/wave6.mjs';

export const meta = {
  "id": "betweysure_com",
  "name": "Betweysure",
  "category": "editorial",
  "weight": 0.95
};

export async function pull() {
  const html = await fetchText('https://betweysure.com/', { timeoutMs: 15000, retries: 0 });
  const fixtures = parseBetweysureFixed(html);
  if (!fixtures.length) throw new Error('Betweysure returned no fixtures');
  return { source: meta.id, fixtures };
}
