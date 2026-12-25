import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

export const CONSENSUS_BOOT_MAX_BYTES = 3 * 1024 * 1024;
export const CONSENSUS_BOOT_MAX_GZIP_BYTES = 500 * 1024;
export const CONSENSUS_INSTANT_BOOT_MAX_BYTES = 512 * 1024;
export const CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES = 120 * 1024;
export const CONSENSUS_INSTANT_BOOT_TARGET_BYTES = 400 * 1024;
export const CONSENSUS_INSTANT_BOOT_TARGET_GZIP_BYTES = 80 * 1024;
export const TRACK_RECORD_MAX_BYTES = 2 * 1024 * 1024;
export const CONSENSUS_DETAIL_MAX_BYTES = 3 * 1024 * 1024;
export const BOOKED_FEEDS_MAX_BYTES = 2 * 1024 * 1024;
export const FEEDS_LITE_MAX_BYTES = 250 * 1024;
export const HIGH_ODDS_INTEL_MAX_BYTES = 150 * 1024;
export const ACCURACY_MAX_BYTES = 2 * 1024 * 1024;

export const FRONTEND_BOOT_FILES = [
  { path: 'public/data/consensus-boot.json', maxBytes: CONSENSUS_INSTANT_BOOT_MAX_BYTES, maxGzipBytes: CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES, required: true },
  { path: 'public/data/consensus.json', maxBytes: CONSENSUS_BOOT_MAX_BYTES, maxGzipBytes: CONSENSUS_BOOT_MAX_GZIP_BYTES, required: true },
];

export const FRONTEND_PAYLOAD_FILES = [
  ...FRONTEND_BOOT_FILES,
  { path: 'public/data/track-record.json', maxBytes: TRACK_RECORD_MAX_BYTES, required: true },
  { path: 'public/data/consensus-detail.json', maxBytes: CONSENSUS_DETAIL_MAX_BYTES, required: false },
  { path: 'public/data/consensus-markets.json', maxBytes: CONSENSUS_DETAIL_MAX_BYTES, required: false },
  { path: 'public/data/booked-feeds.json', maxBytes: BOOKED_FEEDS_MAX_BYTES, required: false },
  { path: 'public/data/feeds-lite.json', maxBytes: FEEDS_LITE_MAX_BYTES, required: false },
  { path: 'public/data/high-odds-intel.json', maxBytes: HIGH_ODDS_INTEL_MAX_BYTES, required: false },
  { path: 'public/data/accuracy.json', maxBytes: ACCURACY_MAX_BYTES, required: false },
];

export function byteLength(value) {
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(JSON.stringify(value));
}

export function gzipLength(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
  return gzipSync(buffer).length;
}

export function assertPayloadSize(label, raw, { maxBytes, maxGzipBytes } = {}) {
  const bytes = byteLength(raw);
  if (maxBytes != null && bytes > maxBytes) {
    throw new Error(`${label} is ${bytes} bytes; budget is ${maxBytes} bytes`);
  }
  if (maxGzipBytes != null) {
    const gzipped = gzipLength(raw);
    if (gzipped > maxGzipBytes) {
      throw new Error(`${label} gzip is ${gzipped} bytes; budget is ${maxGzipBytes} bytes`);
    }
  }
  return bytes;
}

export async function measurePayloadFile(path) {
  const raw = await readFile(path);
  return {
    path,
    bytes: raw.length,
    gzipBytes: gzipSync(raw).length,
  };
}

export async function assertFrontendPayloadBudgets({ files = FRONTEND_PAYLOAD_FILES } = {}) {
  const results = [];
  const failures = [];
  for (const file of files) {
    try {
      await stat(file.path);
    } catch {
      if (file.required) failures.push(`${file.path} is missing`);
      continue;
    }
    const measured = await measurePayloadFile(file.path);
    results.push(measured);
    if (measured.bytes > file.maxBytes) {
      failures.push(`${file.path} is ${measured.bytes} bytes; budget is ${file.maxBytes} bytes`);
    }
    if (file.maxGzipBytes != null && measured.gzipBytes > file.maxGzipBytes) {
      failures.push(`${file.path} gzip is ${measured.gzipBytes} bytes; budget is ${file.maxGzipBytes} bytes`);
    }
  }
  if (failures.length) {
    throw new Error(`Frontend payload budget failed:\n- ${failures.join('\n- ')}`);
  }
  return results;
}
