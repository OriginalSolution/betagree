import { pageAdapter } from './page.mjs';
import { parseEloFoot } from '../lib/wave3.mjs';

export const meta = {
  "id": "elofoot",
  "name": "Elofoot (FR)",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://www.elofoot.com/en/pronostic-du-jour","https://www.elofoot.com/en/pronostic-demain"], parseEloFoot, {});
