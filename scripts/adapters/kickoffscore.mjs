import { pageAdapter } from './page.mjs';
import { parseKickoffScore } from '../lib/wave3.mjs';

export const meta = {
  "id": "kickoffscore",
  "name": "KickoffScore",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://kickoffscore.com/predictions","https://kickoffscore.com/predictions/tomorrow"], parseKickoffScore, {});
