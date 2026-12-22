import { pageAdapter } from './page.mjs';
import { parseFootballWhispersList, parseFootballWhispersDetail } from '../lib/wave3.mjs';

export const meta = {
  timeoutMs: 50000,
  "id": "footballwhispers",
  "name": "Football Whispers",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://footballwhispers.com/"], () => [], { details: { extractLinks: parseFootballWhispersList, parseDetail: parseFootballWhispersDetail, limit: 10 } });
