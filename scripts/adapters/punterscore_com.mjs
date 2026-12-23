import { pageAdapter } from './page.mjs';
import { parsePunterScore } from '../lib/wave6.mjs';

export const meta = {
  "id": "punterscore_com",
  "name": "PunterScore",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "punterscore_supapicks"
};
export const pull = pageAdapter(meta, ["https://www.punterscore.com/", "https://www.punterscore.com/btts-predictions"], parsePunterScore, { timeoutMs: 15000, retries: 0 });
