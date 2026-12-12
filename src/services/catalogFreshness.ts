import type {Book} from '../types';
export const CATALOG_TTL_MS = 30000;
const deadlines = new WeakMap<Book[], number>();
export function setCatalogFreshness(
  books: Book[],
  remainingMs = CATALOG_TTL_MS,
) {
  deadlines.set(
    books,
    Date.now() + Math.max(0, Math.min(CATALOG_TTL_MS, remainingMs)),
  );
  return books;
}
export function catalogExpiresAt(books: Book[]) {
  return deadlines.get(books) ?? Date.now() + CATALOG_TTL_MS;
}
