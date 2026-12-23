import { pageAdapter } from './page.mjs';
import { parseRedScores } from '../lib/wave6.mjs';

export const meta = {
  "id": "redscores_com",
  "name": "RedScores (PT-BR tips)",
  "category": "editorial",
  "weight": 0.95,
  "timeoutMs": 25000
};
export const pull = pageAdapter(meta, ["https://www.redscores.com/pt-br/prognosticos/mais-de-2-5-gols"], parseRedScores, { timeoutMs: 20000, retries: 0 });
