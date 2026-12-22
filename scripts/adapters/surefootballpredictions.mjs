import { pageAdapter } from './page.mjs';
import { parseSureFootball } from '../lib/wave3.mjs';

export const meta = {
  "id": "surefootballpredictions",
  "name": "SureFootballPredictions",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://surefootballpredictions.com/"], parseSureFootball, {});
