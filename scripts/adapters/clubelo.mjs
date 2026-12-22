import { pageAdapter } from './page.mjs';
import { parseClubElo } from '../lib/wave3.mjs';

export const meta = {
  "id": "clubelo",
  "name": "ClubElo Fixtures",
  "category": "statistical model",
  "weight": 1.1
};
export const pull = pageAdapter(meta, ["https://clubelo.com/Fixtures"], parseClubElo, {});
