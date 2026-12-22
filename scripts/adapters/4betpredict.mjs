import { pageAdapter } from './page.mjs';
import { parse4BetPredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "4betpredict",
  "name": "4BetPredict",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.4betpredict.com/"], parse4BetPredict, {});
