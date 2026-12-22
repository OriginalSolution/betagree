import { pageAdapter } from './page.mjs';
import { parseBetaWebNpw } from '../lib/wave3.mjs';

export const meta = {
  "id": "steadypredict",
  "name": "SteadyPredict",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.steadypredict.com/football-predictions-today"], parseBetaWebNpw, {});
