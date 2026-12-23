import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchText } from './http.mjs';

const HELPER = join(dirname(fileURLToPath(import.meta.url)), '../helpers/fetch_page.py');

export async function fetchRemote(url, options = {}) {
  try {
    return await fetchText(url, options);
  } catch (error) {
    const blocked = error.status === 403 || error.status === 429 || /cloudflare|captcha|403/i.test(error.message);
    const transient = /fetch failed|timeout|timed out|aborted|ECONNRESET|ETIMEDOUT|network/i.test(error.message);
    if (!blocked && !transient) throw error;
    return fetchWithCurlCffi(url);
  }
}

export function fetchWithCurlCffi(url) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [HELPER, url], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`curl_cffi timed out for ${url}`));
    }, 35000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout) resolve(stdout);
      else reject(new Error(stderr.trim() || `curl_cffi failed for ${url}`));
    });
  });
}
