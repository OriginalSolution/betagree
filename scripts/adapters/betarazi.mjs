import { pageAdapter } from './page.mjs';
import { parseBetaWebMr } from '../lib/wave3.mjs';

export const meta = {
  "id": "betarazi",
  "name": "Betarazi",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.betarazi.com/double-chance"], parseBetaWebMr, {});
