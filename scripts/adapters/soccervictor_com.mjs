import { pageAdapter } from './page.mjs';
import { parseSoccerVictor } from '../lib/wave5.mjs';

export const meta = {
  "id": "soccervictor_com",
  "name": "SoccerVictor",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://soccervictor.com/"], parseSoccerVictor, { timeoutMs: 15000, retries: 0 });
