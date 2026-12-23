import { pullPronosticDuFoot } from '../lib/wave6.mjs';

export const meta = {
  "id": "pronosticdufoot_com",
  "name": "Pronostic du Foot (FR)",
  "category": "editorial",
  "weight": 0.8
};
export async function pull() {
  const fixtures = await pullPronosticDuFoot();
  return { source: meta.id, fixtures };
}
