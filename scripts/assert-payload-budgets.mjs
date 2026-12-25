import { assertFrontendPayloadBudgets } from './lib/payload-budget.mjs';

const results = await assertFrontendPayloadBudgets();
for (const row of results) {
  console.log(`${row.path}: ${row.bytes} bytes (gzip ${row.gzipBytes})`);
}
console.log('Frontend payload budgets passed');
