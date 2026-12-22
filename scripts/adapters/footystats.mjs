import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const sourceId = 'footystats';
export const meta = {
  id: 'footystats',
  name: 'FootyStats',
  category: 'statistical model',
  weight: 1.05,
};

export async function pull() {
  const helper = join(dirname(fileURLToPath(import.meta.url)), '../helpers/footystats_fetch.py');
  const payload = await runHelper(helper);
  if (payload.skipped || !payload.ok) {
    throw new Error(payload.error || 'FootyStats skipped');
  }
  const fixtures = (payload.fixtures || []).filter((row) => row.home && row.away);
  if (!fixtures.length) throw new Error('FootyStats returned no fixtures');
  return { source: sourceId, fixtures };
}

export { pull as pullFootyStats };

function runHelper(helper) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [helper], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('FootyStats helper timed out'));
    }, 180000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      if (error.code === 'ENOENT') {
        resolve({ ok: false, skipped: true, error: 'python3 is not available', fixtures: [] });
        return;
      }
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout || '{}'));
      } catch {
        reject(new Error(stderr.trim() || `FootyStats helper exited ${code}`));
      }
    });
  });
}
