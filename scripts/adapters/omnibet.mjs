import { pageAdapter } from './page.mjs';
import { parseOmnibet } from '../lib/wave3.mjs';

export const meta = {
  "id": "omnibet",
  "name": "Omnibet (RO)",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://omnibet.ro/pronosticuri/"], parseOmnibet, {});
