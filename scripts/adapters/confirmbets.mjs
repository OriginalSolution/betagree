import { pageAdapter } from './page.mjs';
import { parseConfirmBets } from '../lib/wave3.mjs';

export const meta = {
  "id": "confirmbets",
  "name": "ConfirmBets",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://www.confirmbets.com/Predictions/Free"], parseConfirmBets, {});
