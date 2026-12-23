import { pageAdapter } from './page.mjs';
import { parseWaveBets } from '../lib/wave6.mjs';

export const meta = {
  "id": "wavebets_com",
  "name": "WaveBets",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://wavebets.com/"], parseWaveBets, { timeoutMs: 15000, retries: 0 });
