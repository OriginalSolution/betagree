import { pullSharpModels } from '../lib/wave6.mjs';

export const meta = {
  "id": "sharpmodels_com",
  "name": "SharpModels",
  "category": "statistical model",
  "weight": 1.05
};
export async function pull() {
  const fixtures = await pullSharpModels();
  return { source: meta.id, fixtures };
}
