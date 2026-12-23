import { pageAdapter } from './page.mjs';
import { parseXgoalsPro } from '../lib/wave3.mjs';

export const meta = {
  id: 'xgoalspro',
  name: 'xGoalsPro xG Daily',
  category: 'statistical model',
  weight: 1.05,
  timeoutMs: 25000,
};
export const pull = pageAdapter(meta, ['https://xgoalspro.com/football/xg-daily/'], parseXgoalsPro, { timeoutMs: 12000, retries: 1 });
