import { pageAdapter } from './page.mjs';
import { parseBetperaNetwork } from '../lib/wave6.mjs';

export const meta = {
  "id": "betpera_com",
  "name": "Betpera",
  "category": "editorial",
  "weight": 0.8,
  "sisterGroup": "betpera_network"
};
export const pull = pageAdapter(meta, ["https://betpera.com/"], parseBetperaNetwork, { timeoutMs: 15000, retries: 0 });
