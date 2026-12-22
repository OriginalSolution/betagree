import { pageAdapter } from './page.mjs';
import { parseMeritPredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "meritpredict",
  "name": "MeritPredict",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://meritpredict.com/"], parseMeritPredict, {});
