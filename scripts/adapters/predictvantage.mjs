import { pageAdapter } from './page.mjs';
import { parsePredictVantage } from '../lib/wave3.mjs';

export const meta = {
  "id": "predictvantage",
  "name": "PredictVantage",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://predictvantage.com/value-bets-today"], parsePredictVantage, {});
