import { pageAdapter } from './page.mjs';
import { parsePitchPrediction } from '../lib/wave6.mjs';

export const meta = {
  "id": "pitchprediction_com",
  "name": "PitchPrediction",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://pitchprediction.com/"], parsePitchPrediction, { timeoutMs: 15000, retries: 0 });
