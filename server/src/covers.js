import {resolve, relative, isAbsolute, extname, sep} from 'node:path';

const root = resolve(process.env.COVER_ROOT || 'D:/macthu-assets/covers');
export function localCover(path) {
  if (!path || !isAbsolute(path)) return;
  const inside = relative(root, resolve(path));
  if (
    !inside ||
    inside.startsWith('..') ||
    isAbsolute(inside) ||
    !/^[.](jpe?g|png|webp|gif)$/i.test(extname(inside))
  )
    return;
  return inside.split(sep).join('/');
}
export const coverRoot = root;
export const coverUrl = row =>
  localCover(row.cover_path)
    ? new URL(
        '/api/covers/' + row.id,
        process.env.PUBLIC_URL || 'https://novel.nexflow.click',
      ).href
    : row.cover;
