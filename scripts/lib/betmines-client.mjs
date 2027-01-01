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
  timeoutMs = 45000,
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
  // curl first: Actions can reach BetMines with curl even when fetch and curl_cffi get Cloudflare 403.
  for (const [name, transport] of [['curl', curlTransport], ['fetch', fetchTransport], ['curlCffi', curlCffiTransport]]) {
    const attempts = name === 'curl' ? 3 : 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const result = await transport({ url, method, body, headers: requestHeaders, timeoutMs });
      const accepted = acceptBetminesResponse(result, method);
      if (accepted.ok) {
        if (cache && method === 'GET') await writeCache(cacheKey, accepted.body);
        return accepted.body;
      }
      lastError = accepted.error;
      console.warn(`BetMines ${name} ${method} ${path.split('?')[0]} failed: ${accepted.error?.message || 'rejected'}${accepted.error?.body ? ` ${accepted.error.body}` : ''}`);
      if (accepted.stop) break;
      if (accepted.error?.status === 412 && token) {
        const anon = await transport({ url, method, body, headers: browserHeaders(null, headers), timeoutMs });
        const anonAccepted = acceptBetminesResponse(anon, method);
        if (anonAccepted.ok) {
          console.warn(`BetMines ${name} ${method} ${path.split('?')[0]} ok without auth after HTTP 412`);
          if (cache && method === 'GET') await writeCache(cacheKey, anonAccepted.body);
          return anonAccepted.body;
        }
        console.warn(`BetMines ${name} ${method} ${path.split('?')[0]} anonymous retry failed: ${anonAccepted.error?.message || 'rejected'}`);
      }
    } catch (error) {
      lastError = error;
      console.warn(`BetMines ${name} ${method} ${path.split('?')[0]} error: ${safeError(error)}`);
    }
    if (attempt < attempts && lastError?.blocked) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      continue;
    }
    break;
    }
  }
  throw lastError || new Error('BetMines request failed');
}

export function parseCurlStdout(stdout) {
  const text = String(stdout || '');
  const marker = '__HTTP_STATUS__:';
  const index = text.lastIndexOf(marker);
  if (index < 0) return { status: 0, body: text };
  const status = Number(text.slice(index + marker.length).trim());
  const body = text.slice(0, index).replace(/\n$/, '');
  return { status: Number.isFinite(status) ? status : 0, body };
}

export function acceptBetminesResponse(result, method = 'GET') {
  const body = String(result?.body || '').replace(/^\uFEFF/, '');
  const status = Number(result?.status) || 0;
  if (looksLikeJson(body) && (status === 0 || (status >= 200 && status < 300))) {
    return { ok: true, body };
  }
  if (isCloudflareBlock(status, body)) {
    return { ok: false, error: Object.assign(new Error(`BetMines Cloudflare ${status || 403}`), { status: status || 403, blocked: true }) };
  }
  if (status >= 400) {
    return {
      ok: false,
      stop: status === 401 || status === 404,
      error: Object.assign(new Error(`HTTP ${status} for BetMines`), { status, body: body.slice(0, 180) }),
    };
  }
  if (method === 'GET' && !looksLikeJson(body)) {
    return { ok: false, error: new Error('BetMines returned a non-JSON layout') };
  }
  return { ok: false, error: new Error(`BetMines request failed with HTTP ${status || 'unknown'}`) };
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

async function curlTransport({ url, method, body, headers, timeoutMs }) {
  try {
    return await spawnCurl('curl', buildCurlArgs({ url, method, headers, timeoutMs, compressed: true }), body, timeoutMs + 2000);
  } catch (error) {
    return spawnCurl('curl', buildCurlArgs({ url, method, headers, timeoutMs, compressed: false }), body, timeoutMs + 2000);
  }
}

function curlCffiTransport({ url, method, body, headers, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['scripts/helpers/fetch_page.py', url, method || 'GET'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, BETMINES_FETCH_HEADERS: JSON.stringify(headers || {}) },
    });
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
    if (body) child.stdin.end(body);
    else child.stdin.end();
  });
}

function buildCurlArgs({ url, method, headers, timeoutMs, compressed = true }) {
  const args = ['-sS', '-L', '-X', method, '-m', String(Math.ceil(timeoutMs / 1000)), '-w', '\n__HTTP_STATUS__:%{http_code}'];
  if (compressed) args.splice(2, 0, '--compressed');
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
      const parsed = parseCurlStdout(stdout);
      if (!parsed.status && stderr) reject(new Error(stderr.trim()));
      else resolve(parsed);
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
