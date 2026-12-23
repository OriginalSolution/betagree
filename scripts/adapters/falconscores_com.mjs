import { pageAdapter } from './page.mjs';
import { parseFalconScores } from '../lib/wave6.mjs';

export const meta = {
  "id": "falconscores_com",
  "name": "FalconScores",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://www.falconscores.com/"], parseFalconScores, { timeoutMs: 15000, retries: 0 });
