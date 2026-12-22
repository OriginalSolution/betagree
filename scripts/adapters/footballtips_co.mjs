import { pageAdapter } from './page.mjs';
import { parseFootballTipsCo } from '../lib/wave3.mjs';

export const meta = {
  "id": "footballtips_co",
  "name": "FootballTips.co",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://footballtips.co/"], parseFootballTipsCo, {});
