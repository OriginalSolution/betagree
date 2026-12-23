import { pageAdapter } from './page.mjs';
import { parseVitisport } from '../lib/wave6.mjs';

export const meta = {
  "id": "vitisport_cz",
  "name": "Vitisport quicktips (CZ)",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "vitibet_vitisport"
};
export const pull = pageAdapter(meta, ["https://www.vitisport.cz/index.php?clanek=quicktips&sekce=fotbal&lang=cs"], parseVitisport, { timeoutMs: 15000, retries: 0 });
