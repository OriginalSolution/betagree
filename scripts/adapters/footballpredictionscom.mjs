import { pageAdapter } from './page.mjs';
import { parseFootballPredictionsCom } from '../lib/wave3.mjs';

export const meta = {
  "id": "footballpredictionscom",
  "name": "FootballPredictions.com",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, () => {
    const days = [];
    const now = new Date();
    for (let i = 0; i < 3; i++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      days.push('https://footballpredictions.com/footballpredictions/?date=' + dd + '-' + mm + '-' + d.getUTCFullYear());
    }
    return ['https://footballpredictions.com/footballpredictions/', ...days];
  }, parseFootballPredictionsCom, {});
