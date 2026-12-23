import { pageAdapter } from './page.mjs';
import { parseKingCorrectScore } from '../lib/wave6.mjs';

export const meta = {
  "id": "kingcorrectscore_com",
  "name": "King Of Correct Score",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://kingcorrectscore.com/"], parseKingCorrectScore, { timeoutMs: 15000, retries: 0 });
