import { pageAdapter } from './page.mjs';
import { parseOraclePredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "oraclepredict_com",
  "name": "OraclePredict Double Chance",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://oraclepredict.com/double-chance"], parseOraclePredict, { timeoutMs: 15000, retries: 0 });
