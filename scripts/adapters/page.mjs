import { fetchRemote } from '../lib/remote.mjs';
import { mapPool } from '../lib/http.mjs';
import { dedupeFixtures } from '../lib/picks.mjs';

export function pageAdapter(meta, urls, parse, options = {}) {
  return async function pull() {
    const timeoutMs = options.timeoutMs || 12000;
    const pages = [];
    const errors = [];
    const targets = typeof urls === 'function' ? urls() : urls;
    const fetched = await mapPool(targets, Math.min(4, targets.length || 1), async (url) => {
      try {
        return await fetchRemote(url, { timeoutMs, retries: options.retries ?? 0 });
      } catch (error) {
        errors.push(error.message);
        return '';
      }
    });
    pages.push(...fetched.filter(Boolean));
    const fixtures = [];
    for (const page of pages) {
      try {
        fixtures.push(...(parse(page) || []));
      } catch (error) {
        errors.push(error.message);
      }
    }
    if (options.details && pages[0]) {
      const links = (options.details.extractLinks(pages[0]) || []).slice(0, options.details.limit || 16);
      const details = await mapPool(links, options.details.concurrency || 6, async (url) => {
        try {
          const html = await fetchRemote(url, { timeoutMs: options.details.timeoutMs || 10000, retries: 0 });
          return options.details.parseDetail(html, url);
        } catch {
          return null;
        }
      });
      fixtures.push(...details.filter(Boolean));
    }
    const unique = dedupeFixtures(fixtures);
    if (!unique.length) throw new Error(errors[0] || `${meta.name} returned no fixtures`);
    return { source: meta.id, fixtures: unique };
  };
}
