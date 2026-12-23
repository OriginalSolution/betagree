import { pageAdapter } from './page.mjs';
import { parseIddaaTahminleri } from '../lib/wave6.mjs';

export const meta = {
  "id": "iddaatahminleri_com_tr",
  "name": "İddaa Tahminleri (TR)",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://iddaatahminleri.com.tr/"], parseIddaaTahminleri, { timeoutMs: 15000, retries: 0 });
