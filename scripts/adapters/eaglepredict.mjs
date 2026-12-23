import { pageAdapter } from './page.mjs';
import { parseEaglePredict } from '../lib/wave3.mjs';

export const meta = {
  id: 'eaglepredict',
  name: 'EaglePredict',
  category: 'editorial',
  weight: 0.9,
};
export const pull = pageAdapter(
  meta,
  ['https://eaglepredict.com/today-football-predictions/', 'https://eaglepredict.com/predictions/straight-win/'],
  parseEaglePredict,
  { timeoutMs: 12000, retries: 1 },
);
