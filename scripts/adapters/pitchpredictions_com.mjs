import { pageAdapter } from './page.mjs';
import { parsePitchPredictionsJson } from '../lib/wave6.mjs';

export const meta = {
  "id": "pitchpredictions_com",
  "name": "PitchPredictions",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "pitchpredictions_json_template"
};
export const pull = pageAdapter(meta, ["https://www.pitchpredictions.com/"], parsePitchPredictionsJson, { timeoutMs: 15000, retries: 0 });
