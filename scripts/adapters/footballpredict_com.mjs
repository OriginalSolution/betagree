import { pageAdapter } from './page.mjs';
import { parseFootballPredictCom } from '../lib/wave5.mjs';

export const meta = {
  "id": "footballpredict_com",
  "name": "FootballPredict.com",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://footballpredict.com/"], parseFootballPredictCom, { timeoutMs: 15000, retries: 0 });
