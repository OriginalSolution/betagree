import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LIB_DIR = dirname(fileURLToPath(import.meta.url));
const SCRIPTS_DIR = join(LIB_DIR, '..');

async function listMjs(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.mjs'))
    .map((entry) => join(dir, entry.name))
    .sort();
}

function checkSyntax(file) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(
    result.status,
    0,
    `${file} failed node --check:\n${result.stderr || result.stdout || 'unknown error'}`,
  );
}

test('every scripts/*.mjs and scripts/lib/*.mjs file parses', async () => {
  const files = [...await listMjs(SCRIPTS_DIR), ...await listMjs(LIB_DIR)];
  assert.ok(files.length > 0, 'expected deploy scripts to syntax-check');
  for (const file of files) checkSyntax(file);
});

test('every scripts/lib/*.mjs module imports without a duplicate export or syntax error', async () => {
  const files = (await listMjs(LIB_DIR)).filter((file) => !file.endsWith('.test.mjs'));
  assert.ok(files.length > 0, 'expected library modules to import');
  for (const file of files) {
    await import(pathToFileURL(file).href);
  }
});

test('slim-feed re-exports hydrateBookedFeeds from hydrate-feed', async () => {
  const slimFeed = await import('./slim-feed.mjs');
  const hydrateFeed = await import('./hydrate-feed.mjs');
  assert.equal(typeof slimFeed.hydrateBookedFeeds, 'function');
  assert.equal(slimFeed.hydrateBookedFeeds, hydrateFeed.hydrateBookedFeeds);
  assert.equal(slimFeed.hydrateConsensusFeed, hydrateFeed.hydrateConsensusFeed);
});
