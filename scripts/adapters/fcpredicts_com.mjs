import { pageAdapter } from './page.mjs';
import { parseBetperaNetwork } from '../lib/wave6.mjs';

export const meta = {
  "id": "fcpredicts_com",
  "name": "FCPredicts",
  "category": "editorial",
  "weight": 0.8,
  "sisterGroup": "betpera_network"
};
export const pull = pageAdapter(meta, ["https://fcpredicts.com/"], parseBetperaNetwork, { timeoutMs: 15000, retries: 0 });
