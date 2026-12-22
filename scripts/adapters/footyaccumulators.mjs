import { pageAdapter } from './page.mjs';
import { parseFootyAccumulatorsList, parseFootyAccumulatorsDetail } from '../lib/wave3.mjs';

export const meta = {
  timeoutMs: 50000,
  "id": "footyaccumulators",
  "name": "FootyAccumulators",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://footyaccumulators.com/"], () => [], { details: { extractLinks: parseFootyAccumulatorsList, parseDetail: parseFootyAccumulatorsDetail, limit: 8 } });
