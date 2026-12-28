import {readdir, stat, unlink} from 'node:fs/promises';
import {join} from 'node:path';

const clipName = /^[a-f0-9]{64}\.(wav|m4a)$/;

// drain() serializes writes. Preserve insertion order after the first disk scan.
// Reconcile periodically in case another process has cleaned up the directory.
export function createVoiceCache(directory, maxBytes, {now = Date.now, inspect = stat} = {}) {
  let sizes = new Map();
  let total = 0;
  let rescanAt = 0;

  async function scan() {
    const names = (await readdir(directory, {withFileTypes: true}))
      .filter(entry => entry.isFile() && clipName.test(entry.name));
    const files = [];
    for (let i = 0; i < names.length; i += 32) {
      await Promise.all(names.slice(i, i + 32).map(async entry => {
        const path = join(directory, entry.name);
        try {
          const {size, mtimeMs} = await inspect(path);
          files.push({path, size, mtimeMs});
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }));
    }
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    sizes = new Map(files.map(file => [file.path, file.size]));
    total = files.reduce((sum, file) => sum + file.size, 0);
    rescanAt = now() + 30 * 60 * 1000;
  }

  return async function recordBatch(paths) {
    if (!paths.length) return;
    if (now() >= rescanAt) await scan();
    const keep = new Set(paths);
    for (const path of keep) {
      const {size} = await inspect(path);
      total += size - (sizes.get(path) || 0);
      sizes.delete(path);
      sizes.set(path, size);
    }
    for (const [path, size] of sizes) {
      if (total <= maxBytes) break;
      if (keep.has(path)) continue;
      try {
        await unlink(path);
      } catch (error) {
        if (error.code !== 'ENOENT') continue; // e.g. still playing on Windows
      }
      sizes.delete(path);
      total -= size;
    }
  };
}
