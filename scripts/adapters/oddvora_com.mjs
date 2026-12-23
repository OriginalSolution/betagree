import { pullOddVora } from '../lib/wave6.mjs';

export const meta = {
  "id": "oddvora_com",
  "name": "OddVora model board",
  "category": "statistical model",
  "weight": 1.05
};
export async function pull() {
  const fixtures = await pullOddVora();
  return { source: meta.id, fixtures };
}
