import { pageAdapter } from './page.mjs';
import { parsePassionPredict } from '../lib/wave3.mjs';

export const meta = {
  id: 'passionpredict',
  name: 'PassionPredict',
  category: 'editorial',
  weight: 0.9,
};
export const pull = pageAdapter(
  meta,
  ['https://passionpredict.com/all-football-predictions', 'https://passionpredict.com/football-prediction-tomorrow'],
  parsePassionPredict,
  { timeoutMs: 12000, retries: 1 },
);
