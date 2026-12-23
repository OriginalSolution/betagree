import { pageAdapter } from './page.mjs';
import { parseProPredictz } from '../lib/wave6.mjs';

export const meta = {
  "id": "propredictz_app",
  "name": "ProPredictz",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://propredictz.app/over-2-5-goals-predictions"], parseProPredictz, { timeoutMs: 15000, retries: 0 });
