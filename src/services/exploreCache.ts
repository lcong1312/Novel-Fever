import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Book} from '../types';
import {
  clearScreenCache,
  getAnyScreenCache,
  setScreenCache,
} from './screenCache';
import {catalogExpiresAt} from './catalogFreshness';

export type ExploreSection = 'books' | 'featured' | 'suggested';
export type ExploreSnapshot = Partial<
  Record<ExploreSection, {books: Book[]; fetchedAt: number; expiresAt: number}>
>;
export const EXPLORE_TTL_MS = 30000;
const KEY = 'novelfever.catalog.explore.v2';
export const exploreSections: ExploreSection[] = [
  'books',
  'featured',
  'suggested',
];
const limits: Record<ExploreSection, number> = {
  books: 20,
  featured: 9,
  suggested: 6,
};
let writes = Promise.resolve();

export function clearExploreSnapshot() {
  clearScreenCache(KEY);
  writes = writes
    .catch(() => undefined)
    .then(() => AsyncStorage.removeItem(KEY));
  return writes;
}

export function getExploreSnapshot(): ExploreSnapshot {
  return getAnyScreenCache<ExploreSnapshot>(KEY) || {};
}
export function isExploreSectionFresh(section: ExploreSection) {
  const entry = getExploreSnapshot()[section];
  return Boolean(
    entry &&
      Date.now() < entry.expiresAt &&
      Date.now() - entry.fetchedAt < EXPLORE_TTL_MS,
  );
}
export async function loadExploreSnapshot() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw && raw.length <= 256 * 1024) {
      const saved = JSON.parse(raw) as ExploreSnapshot;
      const current = {...getExploreSnapshot()};
      for (const section of exploreSections) {
        const entry = saved?.[section];
        if (
          entry &&
          Array.isArray(entry.books) &&
          Number.isFinite(entry.fetchedAt) &&
          Number.isFinite(entry.expiresAt) &&
          entry.fetchedAt <= Date.now() &&
          entry.fetchedAt > (current[section]?.fetchedAt || 0) &&
          entry.books.every(
            book =>
              typeof book?.id === 'string' && typeof book?.title === 'string',
          )
        ) {
          current[section] = {
            ...entry,
            books: entry.books.slice(0, limits[section]),
          };
        }
      }
      setScreenCache(KEY, current);
    }
  } catch {
    /* A missing or corrupt snapshot must not prevent network loading. */
  }
  return getExploreSnapshot();
}
export function saveExploreSection(section: ExploreSection, books: Book[]) {
  // Only public fields are persisted in the shared catalog snapshot.
  const publicBooks = books.slice(0, limits[section]).map(book => {
    const publicBook = {...book};
    publicBook.descriptionPreview ??= publicBook.description?.slice(0, 300);
    delete publicBook.description;
    delete publicBook.isFavorite;
    delete publicBook.following;
    delete publicBook.currentChapterId;
    delete publicBook.currentChapterIndex;
    return publicBook;
  });
  setScreenCache(KEY, {
    ...getExploreSnapshot(),
    [section]: {
      books: publicBooks,
      fetchedAt: Date.now(),
      expiresAt: catalogExpiresAt(books),
    },
  });
  writes = writes
    .catch(() => undefined)
    .then(() =>
      AsyncStorage.setItem(KEY, JSON.stringify(getExploreSnapshot())),
    );
  void writes.catch(() => undefined);
}
