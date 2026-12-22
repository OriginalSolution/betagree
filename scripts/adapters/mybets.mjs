import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = {
  id: 'mybets',
  name: 'MyBets.today',
  category: 'statistical model',
  weight: 0.95,
  sisterGroup: 'siron_apps',
};

export async function pull() {
  const html = await fetchRemote('https://www.mybets.today/soccer-predictions/');
  const fixtures = parseMyBets(html);
  if (!fixtures.length) throw new Error('MyBets.today returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseMyBets(html) {
  const fixtures = [];
  const blocks = String(html).split(/itemtype='https:\/\/schema.org\/SportsEvent'/i).slice(1);
  for (const block of blocks) {
    const home = decodeHtml(block.match(/class='homespan'>([^<]+)/)?.[1]);
    const away = decodeHtml(block.match(/class='awayspan'>([^<]+)/)?.[1]);
    const kickoff = block.match(/datetime='([^']+)'/)?.[1];
    const tip = decodeHtml(block.match(/class='tip'[^>]*>([^<]+)/)?.[1] || block.match(/>([12X])<\/(?:div|span)>/)?.[1]);
    const markets = marketFromPick(tip);
    const parsed = fixture(home, away, kickoff ? new Date(kickoff).toISOString() : null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
