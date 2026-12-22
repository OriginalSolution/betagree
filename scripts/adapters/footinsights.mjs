import { pageAdapter } from './page.mjs';
import { parseFootInsights } from '../lib/wave3.mjs';

export const meta = {
  "id": "footinsights",
  "name": "FootInsights",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://footinsights.com/"], parseFootInsights, {});
