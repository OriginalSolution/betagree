import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKIP = new Set(['registry.mjs', 'blocked.mjs', 'page.mjs']);

export async function loadRegistry() {
  const dir = dirname(fileURLToPath(import.meta.url));
  const files = (await readdir(dir))
    .filter((file) => file.endsWith('.mjs') && !SKIP.has(file))
    .sort();

  const adapters = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(join(dir, file)).href);
    const id = mod.meta?.id || mod.sourceId;
    const pull = mod.pull || mod.default;
    if (!id || typeof pull !== 'function') {
      console.warn(`Skipping adapter ${file}: missing id or pull()`);
      continue;
    }
    adapters.push({
      id,
      name: mod.meta?.name || id,
      category: mod.meta?.category || 'statistical model',
      weight: Number(mod.meta?.weight) > 0 ? Number(mod.meta.weight) : 1,
      sisterGroup: mod.meta?.sisterGroup || null,
      timeoutMs: Number(mod.meta?.timeoutMs) > 0 ? Number(mod.meta.timeoutMs) : null,
      file,
      pull,
    });
  }
  return adapters;
}

export function registryWeights(adapters) {
  return Object.fromEntries(adapters.map((adapter) => [adapter.id, adapter.weight]));
}

export function registryNames(adapters) {
  return Object.fromEntries(adapters.map((adapter) => [adapter.id, adapter.name]));
}
