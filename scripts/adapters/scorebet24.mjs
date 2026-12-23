import { pageAdapter } from './page.mjs';
import { parseScoreBet24 } from '../lib/wave3.mjs';
import { upcomingIsoDates } from '../lib/htmlparse.mjs';

export const meta = {
  id: 'scorebet24',
  name: 'ScoreBet24',
  category: 'statistical model',
  weight: 1,
};
export const pull = pageAdapter(
  meta,
  () => {
    const date = upcomingIsoDates(1)[0];
    return [
      `https://scorebet24.com/under-over-2-5-goals-tips/?date=${date}`,
      `https://scorebet24.com/btts-tips-predictions/?date=${date}`,
      `https://scorebet24.com/1x2-mathematical-football-predictions/?date=${date}`,
    ];
  },
  parseScoreBet24,
  { timeoutMs: 12000, retries: 1 },
);
