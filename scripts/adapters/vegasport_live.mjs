import { pullVegaSport } from '../lib/wave6.mjs';

export const meta = {
  "id": "vegasport_live",
  "name": "VegaSport",
  "category": "editorial",
  "weight": 0.95
};
export async function pull() {
  const fixtures = await pullVegaSport();
  return { source: meta.id, fixtures };
}
