import { pageAdapter } from './page.mjs';
import { parseSoccerGhost } from '../lib/wave6.mjs';

export const meta = {
  "id": "soccerghost_com",
  "name": "SoccerGhost",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://soccerghost.com/predictions"], parseSoccerGhost, { timeoutMs: 15000, retries: 0 });
