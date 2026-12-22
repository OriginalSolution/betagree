import { pageAdapter } from './page.mjs';
import { parseAdibet } from '../lib/wave3.mjs';

export const meta = {
  "id": "adibet",
  "name": "Adibet (IL)",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.adibet.com/"], parseAdibet, {});
