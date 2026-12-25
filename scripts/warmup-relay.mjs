import { warmupSportyBetRelay } from './lib/automation.mjs';

const result = await warmupSportyBetRelay();
for (const row of result.results) {
  const status = row.status != null ? `HTTP ${row.status}` : row.error;
  console.log(`Relay warmup ${row.method} ${row.url}: ${status} in ${row.ms}ms`);
}
if (!result.ok) {
  console.warn('SportyBet relay warmup did not get a healthy response; continuing the autonomous run');
}
