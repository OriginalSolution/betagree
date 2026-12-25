import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CONSENSUS_BOOT_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
  TRACK_RECORD_MAX_BYTES,
  assertFrontendPayloadBudgets,
  assertPayloadSize,
} from './payload-budget.mjs';

test('fails loudly when a frontend boot payload exceeds the raw budget', () => {
  const oversized = 'x'.repeat(CONSENSUS_BOOT_MAX_BYTES + 10);
  assert.throws(() => assertPayloadSize('consensus.json', oversized, { maxBytes: CONSENSUS_BOOT_MAX_BYTES }), /budget/);
});

test('fails loudly when consensus-boot.json exceeds the instant-boot budget', () => {
  const oversized = 'x'.repeat(CONSENSUS_INSTANT_BOOT_MAX_BYTES + 10);
  assert.throws(
    () => assertPayloadSize('consensus-boot.json', oversized, {
      maxBytes: CONSENSUS_INSTANT_BOOT_MAX_BYTES,
      maxGzipBytes: CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
    }),
    /budget/,
  );
});

test('fails loudly when track-record.json exceeds 2 MB', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'betagree-budget-'));
  const path = join(dir, 'track-record.json');
  await writeFile(path, 'y'.repeat(TRACK_RECORD_MAX_BYTES + 25));
  await assert.rejects(
    () => assertFrontendPayloadBudgets({ files: [{ path, maxBytes: TRACK_RECORD_MAX_BYTES, required: true }] }),
    /budget/,
  );
});
