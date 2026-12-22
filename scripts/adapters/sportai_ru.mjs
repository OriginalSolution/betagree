import { pageAdapter } from './page.mjs';
import { parseSportAiRu } from '../lib/wave3.mjs';

export const meta = {
  "id": "sportai_ru",
  "name": "Sport-AI.ru",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://sport-ai.ru/predictions"], parseSportAiRu, {});
