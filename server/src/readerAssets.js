import {readFile, stat} from 'node:fs/promises';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';
import {isReaderHost} from './readerSession.js';

const compress = promisify(gzip);
const assets = new Set([
  'index.html',
  'reader.css',
  'reader.js',
  'speech.js',
  'shelf.js',
  'reader-icon.png',
]);
const cache = new Map();

// Keep at most one uncompressed and one compressed copy per known asset.
// A deployment can update these files without restarting the API.
export async function readerAssets(req, res, next) {
  if (!['GET', 'HEAD'].includes(req.method) || !isReaderHost(req)) return next();
  const file = req.path === '/' ? 'index.html' : req.path.slice(1);
  if (!assets.has(file)) return next();
  const path = new URL('../reader/web/' + file, import.meta.url);
  const {mtimeMs, size} = await stat(path);
  let entry = cache.get(file);
  if (!entry || entry.mtimeMs !== mtimeMs || entry.size !== size) {
    const raw = await readFile(path);
    entry = {mtimeMs, size, raw, gzip: file.endsWith('.png') ? null : await compress(raw)};
    cache.set(file, entry);
  }
  res.type(file.split('.').pop());
  if (!file.endsWith('.png'))
    res.set('Content-Type', res.get('Content-Type').split(';')[0] + '; charset=utf-8');
  res.set(
    'Cache-Control',
    file !== 'index.html' && /^\d{1,6}$/.test(req.query.v || '') ? 'public, max-age=86400' : 'no-cache',
  );
  res.vary('Accept-Encoding');
  if (entry.gzip && req.acceptsEncodings('gzip', 'identity') === 'gzip') {
    res.set('Content-Encoding', 'gzip');
    return res.send(entry.gzip);
  }
  res.send(entry.raw);
}
