import { pageAdapter } from './page.mjs';
import { parseBetaWebNpw } from '../lib/wave3.mjs';

export const meta = {
  "id": "scorevoro",
  "name": "ScoreVoro",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.scorevoro.com/btts-tips"], parseBetaWebNpw, {});
