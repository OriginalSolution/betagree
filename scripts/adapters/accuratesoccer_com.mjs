import { pageAdapter } from './page.mjs';
import { parseAccurateSoccer } from '../lib/wave5.mjs';

export const meta = {
  "id": "accuratesoccer_com",
  "name": "AccurateSoccer 2.5 Goals",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://accuratesoccer.com/25-goals-prediction-today"], parseAccurateSoccer, { timeoutMs: 15000, retries: 0 });
