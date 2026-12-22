import { pageAdapter } from './page.mjs';
import { parseBetalzer } from '../lib/wave3.mjs';

export const meta = {
  "id": "betalzer",
  "name": "Betalzer",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://betalzer.net/"], parseBetalzer, {});
