import { pageAdapter } from './page.mjs';
import { parseKickoff } from '../lib/wave3.mjs';

export const meta = {
  "id": "kickoff",
  "name": "Kickoff.co.uk",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://www.kickoff.co.uk/predictions/"], parseKickoff, {});
