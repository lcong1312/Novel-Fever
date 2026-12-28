// Local data is optional. Keep reading when storage is blocked, full or from an older release.
export function readPreference(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function remember(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export const validBookId = value =>
  typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value);
export const validOffset = n =>
  Number.isSafeInteger(n) && n >= 0 && n <= 9999999;
const label = value => (typeof value === 'string' ? value.slice(0, 500) : '');
function entry(id, raw) {
  const b = raw?.book;
  if (
    !validBookId(id) ||
    b?.id !== 'macthu-book-' + id ||
    typeof b.title !== 'string'
  )
    return;
  const saved = raw.saved === true;
  const time = Number.isSafeInteger(raw.time) && raw.time > 0 ? raw.time : 0;
  if (!saved && !time) return;
  const book = {
    id: b.id,
    title: label(b.title),
    author_name: label(b.author_name),
    chapter_count: validOffset(b.chapter_count) ? b.chapter_count : 0,
    genres: [{name: label(b.genres?.[0]?.name)}],
    has_local_cover: b.has_local_cover !== false,
  };
  const offset = validOffset(raw.offset) ? raw.offset : undefined;
  return {saved, time, book, offset};
}
function loadShelf() {
  const shelf = Object.create(null);
  try {
    const data = JSON.parse(readPreference('books') || '{}');
    for (const [id, raw] of Object.entries(data)) {
      const item = entry(id, raw);
      if (item) shelf[id] = item;
    }
  } catch {
    /* Ignore malformed old records. */
  }
  return shelf;
}
export let library = loadShelf();
window.addEventListener('storage', e => {
  if (e.key === 'books' || e.key === null) library = loadShelf();
});
export function saveEntry(id, patch) {
  const value = entry(id, {...library[id], ...patch});
  if (value) library[id] = value;
  else delete library[id];
  return remember('books', JSON.stringify(library));
}
