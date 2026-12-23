import { pageAdapter } from './page.mjs';
import { parseSureForebet } from '../lib/wave5.mjs';

export const meta = {
  "id": "sureforebet_com",
  "name": "SureForebet",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://sureforebet.com/"], parseSureForebet, { timeoutMs: 15000, retries: 0 });
