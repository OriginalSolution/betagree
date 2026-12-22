import { pageAdapter } from './page.mjs';
import { parseVerdict } from '../lib/wave3.mjs';

export const meta = {
  "id": "verdict_football",
  "name": "Verdict.football",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://verdict.football/"], parseVerdict, {});
