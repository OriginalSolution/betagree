import { pageAdapter } from './page.mjs';
import { parseVictoryScores } from '../lib/wave6.mjs';

export const meta = {
  "id": "victoryscores_com",
  "name": "VictoryScores",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "acepredict_victoryscores"
};
export const pull = pageAdapter(meta, ["https://victoryscores.com/"], parseVictoryScores, { timeoutMs: 15000, retries: 0 });
