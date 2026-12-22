// Shared factory for Cloudflare-fronted sources that should stay registered.
import { fetchRemote } from '../lib/remote.mjs';

export function blockedAdapter(meta, urls, parse) {
  return {
    meta,
    async pull() {
      const errors = [];
      const fixtures = [];
      for (const url of urls) {
        try {
          fixtures.push(...parse(await fetchRemote(url)));
        } catch (error) {
          errors.push(error.message);
        }
      }
      if (!fixtures.length) throw new Error(errors[0] || `${meta.name} returned no fixtures`);
      return { source: meta.id, fixtures };
    },
  };
}
