import { fetchRemote } from '../lib/remote.mjs';
import { parseBetwizadFixed } from '../lib/wave6.mjs';

export const meta = { id: 'betwizad', name: 'Betwizad', category: 'statistical model', weight: 1.0 };

export async function pull() {
  const html = await fetchRemote('https://betwizad.com/', { timeoutMs: 15000, retries: 0 });
  const fixtures = parseBetwizad(html);
  if (!fixtures.length) throw new Error('Betwizad returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetwizad(html) {
  return parseBetwizadFixed(html);
}
