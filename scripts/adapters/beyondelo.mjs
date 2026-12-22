import { pageAdapter } from './page.mjs';
import { parseBeyondElo } from '../lib/wave3.mjs';

export const meta = {
  "id": "beyondelo",
  "name": "beyondELO",
  "category": "statistical model",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://beyondelo.com/"], parseBeyondElo, {});
