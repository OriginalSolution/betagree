import { pageAdapter } from './page.mjs';
import { parseBetaWebNpw } from '../lib/wave3.mjs';

export const meta = {
  "id": "tiporacle",
  "name": "TipOracle",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.tiporacle.com/over-2-5-goals"], parseBetaWebNpw, {});
