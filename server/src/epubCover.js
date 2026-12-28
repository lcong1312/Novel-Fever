import {randomUUID} from 'node:crypto';
import {mkdir, open, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {coverRoot, localCover} from './covers.js';

// Only decode raster formats. In particular, never render publisher-supplied SVG or HTML.
export async function decodeCover(bytes) {
  const header = bytes.toString('latin1', 0, 12);
  if (
    !header.startsWith('\x89PNG\r\n\x1a\n') &&
    !/^(?:\xff\xd8\xff|GIF8[79]a|RIFF[\s\S]{4}WEBP)/.test(header)
  )
    return;
  const {default: sharp} = await import('sharp');
  return sharp(bytes, {limitInputPixels: 24000000})
    .autoOrient()
    .resize({width: 1200, height: 1800, fit: 'inside', withoutEnlargement: true})
    .flatten({background: 'white'})
    .jpeg({quality: 90})
    .toBuffer()
    .catch(() => undefined);
}

const directory = join(coverRoot, 'epub');

export async function saveEpubCover(novelId, bytes) {
  await mkdir(directory, {recursive: true});
  const path = join(directory, novelId + '-' + randomUUID() + '.jpg');
  const file = await open(path, 'wx', 0o600);
  try {
    try {
      await file.writeFile(bytes);
    } finally {
      await file.close();
    }
  } catch (error) {
    await removeEpubCover(novelId, path);
    throw error;
  }
  return path;
}

export async function removeEpubCover(novelId, path) {
  const name = localCover(path);
  if (!name?.startsWith('epub/' + novelId + '-') || !/^epub\/\d+-[a-f0-9-]{36}\.jpg$/.test(name)) return;
  await unlink(path).catch(error => {
    if (error.code !== 'ENOENT') console.error('EPUB cover cleanup failed', error.code);
  });
}
