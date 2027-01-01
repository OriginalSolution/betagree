import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const BETMINES_API = 'https://api.betmines.com/betmines/v1';
export const BETMINES_CACHE_PATH = 'data/betmines-cache.json';
export const BETMINES_SNAPSHOT_PATH = 'data/betmines-snapshot.json';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MIN_INTERVAL_MS = 280;
const DEFAULT_TTL_MS = 25 * 60 * 1000;

let lastRequestAt = 0;
let memoryCache = null;
let session = { token: null, premium: false, attempted: false };

export function isoNoMs(date) {
  return new Date(date).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function credentialsFromEnv(env = process.env) {
  const username = String(env.BETMINES_USERNAME || '').trim();
  const password = String(env.BETMINES_PASSWORD || '');
  if (!username || !password) return null;
  return { username, password };
}

export function browserHeaders(token = null, extra = {}) {
  const headers = {
    Accept: 'application/json,text/plain;q=0.8,*/*;q=0.5',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: 'https://betmines.com',
    Referer: 'https://betmines.com/',
    'User-Agent': UA,
    ...extra,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function isCloudflareBlock(status, body) {
  const text = String(body || '').slice(0, 800);
  if (status === 403 || status === 429) return true;
  return /attention required|just a moment|cf-browser-verification|cloudflare/i.test(text) && /<html/i.test(text);
}

export function looksLikeJson(body) {
  const text = String(body || '').trim();
  return text.startsWith('{') || text.startsWith('[');
}

export async function ensureBetminesSession({ env = process.env } = {}) {
  if (session.attempted) return session;
  session.attempted = true;
  const creds = credentialsFromEnv(env);
  if (!creds) {
    session = { token: null, premium: false, attempted: true };
    return session;
  }
  try {
    const body = new URLSearchParams({ username: creds.username, password: creds.password }).toString();
    const raw = await betminesRequest('/login?doCheck=true&language=en', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      skipAuth: true,
      cache: false,
    });
    const parsed = JSON.parse(raw);
    const token = parsed?.access_token || parsed?.token || null;
    if (!token) throw new Error('BetMines login returned no token');
    session.token = token;
    try {
      const me = JSON.parse(await betminesRequest('/users/me?includeSubscription=true', { cache: false }));
      session.premium = Boolean(me?.userSubscription);
    } catch {
      session.premium = Boolean(parsed?.userSubscription);
    }
    console.log(`BetMines login ok · premium ${session.premium ? 'yes' : 'no'}`);
  } catch (error) {
    console.warn(`BetMines login skipped: ${safeError(error)}`);
    session.token = null;
    session.premium = false;
  }
  return session;
}

export function currentBetminesSession() {
  return session;
}

export function resetBetminesSession() {
  session = { token: null, premium: false, attempted: false };
}

export async function betminesGet(path, options = {}) {
  await ensureBetminesSession();
  return betminesRequest(path, options);
}

export async function betminesJson(path, options = {}) {
  const raw = await betminesGet(path, options);
  return JSON.parse(raw);
}

export async function betminesRequest(path, {
  method = 'GET',
  body = null,
  headers = {},
  skipAuth = false,
  cache = true,
  ttlMs = DEFAULT_TTL_MS,
  timeoutMs = 20000,
} = {}) {
  const url = path.startsWith('http') ? path : `${BETMINES_API}${path}`;
  const token = skipAuth ? null : session.token;
  const cacheKey = `${method}:${url}:${token ? 'auth' : 'anon'}`;
  if (cache && method === 'GET') {
    const hit = await readCache(cacheKey, ttlMs);
    if (hit) return hit;
  }
  await rateLimit();
  const requestHeaders = browserHeaders(token, headers);
  let lastError = null;
  for (const transport of [fetchTransport, curlTransport, curlCffiTransport]) {
    try {
      const result = await transport({ url, method, body, headers: requestHeaders, timeoutMs });
      if (isCloudflareBlock(result.status, result.body)) {
        lastError = Object.assign(new Error(`BetMines Cloudflare ${result.status}`), { status: result.status, blocked: true });
        continue;
      }
      if (result.status >= 400) {
        lastError = Object.assign(new Error(`HTTP ${result.status} for BetMines`), { status: result.status, body: String(result.body || '').slice(0, 180) });
        if (result.status === 401 || result.status === 404) break;
        continue;
      }
      if (!looksLikeJson(result.body) && method === 'GET') {
        lastError = new Error('BetMines returned a non-JSON layout');
        continue;
      }
      if (cache && method === 'GET') await writeCache(cacheKey, result.body);
      return result.body;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('BetMines request failed');
}

export async function probeBetminesReachability() {
  const report = { fetch: null, curl: null, curlCffi: null, reachable: false, transport: null };
  const url = `${BETMINES_API}/leagues/topleagues`;
  const headers = browserHeaders();
  for (const [name, transport] of [['fetch', fetchTransport], ['curl', curlTransport], ['curlCffi', curlCffiTransport]]) {
    try {
      const result = await transport({ url, method: 'GET', headers, timeoutMs: 15000 });
      report[name] = { status: result.status, json: looksLikeJson(result.body), blocked: isCloudflareBlock(result.status, result.body) };
      if (!report.reachable && result.status === 200 && looksLikeJson(result.body)) {
        report.reachable = true;
        report.transport = name;
      }
    } catch (error) {
      report[name] = { error: safeError(error) };
    }
  }
  return report;
}

async function fetchTransport({ url, method, body, headers, timeoutMs }) {
  const response = await fetch(url, {
    method,
    headers,
    body: body || undefined,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: response.status, body: await response.text() };
}

function curlTransport({ url, method, body, headers, timeoutMs }) {
  return spawnCurl('curl', buildCurlArgs({ url, method, headers, timeoutMs }), body, timeoutMs + 2000);
}

function curlCffiTransport({ url, method, body, headers, timeoutMs }) {
  if (method !== 'GET') {
    return Promise.reject(new Error('curl_cffi helper is GET-only'));
  }
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['scripts/helpers/fetch_page.py', url], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('curl_cffi timed out'));
    }, timeoutMs + 5000);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout) resolve({ status: 200, body: stdout });
      else reject(new Error(stderr.trim() || `curl_cffi failed (${code})`));
    });
  });
}

function buildCurlArgs({ url, method, headers, timeoutMs }) {
  const args = ['-sS', '-L', '--compressed', '-X', method, '-m', String(Math.ceil(timeoutMs / 1000)), '-w', '\n__HTTP_STATUS__:%{http_code}'];
  for (const [key, value] of Object.entries(headers || {})) {
    if (value == null || value === '') continue;
    args.push('-H', `${key}: ${value}`);
  }
  if (method !== 'GET') args.push('--data-binary', '@-');
  args.push(url);
  return args;
}

function spawnCurl(cmd, args, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('curl timed out'));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', () => {
      clearTimeout(timer);
      const match = stdout.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
      const status = match ? Number(match[1]) : 0;
      const text = match ? stdout.slice(0, match.index) : stdout;
      if (!status && stderr) reject(new Error(stderr.trim()));
      else resolve({ status, body: text });
    });
    if (body) child.stdin.end(body);
    else child.stdin.end();
  });
}

async function rateLimit() {
  const wait = MIN_INTERVAL_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
}

async function loadCacheFile() {
  if (memoryCache) return memoryCache;
  try {
    memoryCache = JSON.parse(await readFile(BETMINES_CACHE_PATH, 'utf8'));
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

async function readCache(key, ttlMs) {
  const cache = await loadCacheFile();
  const row = cache[key];
  if (!row?.body || !row?.at) return null;
  if (Date.now() - row.at > ttlMs) return null;
  return row.body;
}

async function writeCache(key, body) {
  const cache = await loadCacheFile();
  cache[key] = { at: Date.now(), body };
  memoryCache = cache;
  try {
    await mkdir(dirname(BETMINES_CACHE_PATH), { recursive: true });
    await writeFile(BETMINES_CACHE_PATH, JSON.stringify(cache));
  } catch {
    /* cache is best-effort */
  }
}

function safeError(error) {
  return String(error?.message || error || 'unknown error').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
}
