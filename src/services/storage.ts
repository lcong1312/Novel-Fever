import AsyncStorage from '@react-native-async-storage/async-storage';
import {NativeModules, Platform} from 'react-native';
import type {
  Book,
  Chapter,
  ReaderSettings,
  ReadingProgress,
  TtsProgress,
  User,
} from '../types';
import {decryptNovelFeverContent} from './decrypt';
import {clearAllScreenCaches} from './screenCache';
import {removeAuthToken, storeAuthToken} from './sessionToken';
export {getAuthToken} from './sessionToken';

type ChapterPayload = Pick<Chapter, 'content' | 'encryptedContent'>;

const nativeChapterFileStorage = NativeModules.ChapterFileStorage as
  | {
      writeChapter: (
        chapterId: string,
        content?: string | null,
        encryptedContent?: string | null,
      ) => Promise<boolean>;
      readChapter: (chapterId: string) => Promise<ChapterPayload>;
      deleteChapter: (chapterId: string) => Promise<boolean>;
    }
  | undefined;

const KEYS = {
  books: 'novelfever.macthu.v1.books',
  chapters: 'novelfever.macthu.v1.chapters',
  chapterIds: 'novelfever.macthu.v1.chapterIds',
  chapterPrefix: 'novelfever.macthu.v1.chapter.',
  bookChapterIdsPrefix: 'novelfever.macthu.v1.bookChapterIds.',
  progress: 'novelfever.macthu.v1.progress',
  ttsProgress: 'novelfever.macthu.v1.ttsProgress',
  settings: 'novelfever.settings',
  currentUser: 'novelfever.macthu.v1.currentUser',
  librarySettings: 'novelfever.librarySettings',
  librarySyncPending: 'novelfever.macthu.v1.librarySyncPending',
  librarySyncedUserId: 'novelfever.macthu.v1.librarySyncedUserId',
};

const LEGACY_DEMO_BOOK_ID = 'demo-ly-gia';
const LEGACY_DEMO_CHAPTER_ID = '25251675';

export const defaultSettings: ReaderSettings = {
  fontSize: 18,
  fontFamily: 'AvenirNext',
  lineHeight: 1.75,
  theme: 'cream',
  readingMode: 'scrolling',
  ttsRate: 0.5,
  ttsPitch: 1,
};

async function privateMapKey(key: string) {
  if (![KEYS.books, KEYS.progress, KEYS.ttsProgress].includes(key)) {
    return key;
  }
  const user = await getCurrentUser();
  return `${key}.${user?.id ? `user.${user.id}` : 'guest'}`;
}

async function getMap<T>(key: string) {
  try {
    const raw = await AsyncStorage.getItem(await privateMapKey(key));
    return raw ? (JSON.parse(raw) as Record<string, T>) : {};
  } catch (err) {
    if (key === KEYS.chapters) {
      await AsyncStorage.removeItem(KEYS.chapters).catch(() => undefined);
      return {};
    }
    throw err;
  }
}

async function setMap<T>(key: string, value: Record<string, T>) {
  await AsyncStorage.setItem(await privateMapKey(key), JSON.stringify(value));
}

async function getJson<T>(key: string) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch (err) {
    if (key === KEYS.chapters || key.startsWith(KEYS.chapterPrefix)) {
      await AsyncStorage.removeItem(key).catch(() => undefined);
      return undefined;
    }
    throw err;
  }
}

function chapterKey(chapterId: string) {
  return `${KEYS.chapterPrefix}${chapterId}`;
}

async function getChapterIds() {
  return (await getJson<string[]>(KEYS.chapterIds)) || [];
}

async function saveChapterIds(ids: string[]) {
  await AsyncStorage.setItem(
    KEYS.chapterIds,
    JSON.stringify([...new Set(ids)]),
  );
}

async function dropLegacyChapterStore() {
  await AsyncStorage.removeItem(KEYS.chapters).catch(() => undefined);
}

async function getStoredChapter(chapterId: string) {
  const chapter = await getJson<Chapter>(chapterKey(chapterId));
  if (!chapter) {
    return undefined;
  }
  return hydrateChapterPayload(chapter);
}

function stripChapterPayload(chapter: Chapter, payloadStored = false): Chapter {
  if (!payloadStored && Platform.OS !== 'android') {
    return chapter;
  }
  const metadata = {...chapter};
  delete metadata.content;
  delete metadata.encryptedContent;
  return metadata;
}

async function hydrateChapterPayload(chapter: Chapter) {
  let hydrated = chapter;
  if (Platform.OS === 'android' && nativeChapterFileStorage) {
    try {
      const payload = await nativeChapterFileStorage.readChapter(chapter.id);
      hydrated = {
        ...chapter,
        content: payload.content ?? chapter.content,
        encryptedContent: payload.encryptedContent ?? chapter.encryptedContent,
      };
    } catch (_err) {
      hydrated = chapter;
    }
  }

  if (!hydrated.content?.trim() && hydrated.encryptedContent?.trim()) {
    try {
      return {
        ...hydrated,
        content: decryptNovelFeverContent(hydrated.encryptedContent),
      };
    } catch (_err) {
      return hydrated;
    }
  }

  return hydrated;
}

async function writeChapterPayload(chapter: Chapter) {
  if (chapter.content === undefined && chapter.encryptedContent === undefined) {
    return false;
  }
  if (Platform.OS !== 'android') {
    return false;
  }
  if (!nativeChapterFileStorage) {
    throw new Error(
      'Bản app hiện tại chưa có bộ lưu chương offline mới. Hãy build/cài lại app rồi tải lại chương.',
    );
  }
  await nativeChapterFileStorage.writeChapter(
    chapter.id,
    chapter.content ?? null,
    chapter.encryptedContent ?? null,
  );
  return true;
}

let demoMigration: Promise<void> | undefined;
export function removeLegacyDemoData() {
  if (!demoMigration) demoMigration = migrateLegacyDemo().catch(error => {
    demoMigration = undefined;
    throw error;
  });
  return demoMigration;
}
async function migrateLegacyDemo() {
  const marker = 'nf:legacy-demo-removed:v1';
  if (await AsyncStorage.getItem(marker)) return;
  const [books, progress] = await Promise.all([
    getMap<Book>(KEYS.books),
    getMap<ReadingProgress>(KEYS.progress),
  ]);

  const hasBook = LEGACY_DEMO_BOOK_ID in books;
  const hasProgress = LEGACY_DEMO_BOOK_ID in progress;
  delete books[LEGACY_DEMO_BOOK_ID];
  delete progress[LEGACY_DEMO_BOOK_ID];

  await Promise.all([
    hasBook && setMap(KEYS.books, books),
    deleteOfflineChapter(LEGACY_DEMO_CHAPTER_ID),
    dropLegacyChapterStore(),
    hasProgress && setMap(KEYS.progress, progress),
  ]);
  await AsyncStorage.setItem(marker, '1');
}

export async function markLibrarySyncPending() {
  await AsyncStorage.setItem(KEYS.librarySyncPending, '1');
}

export async function clearLibrarySyncPending() {
  await AsyncStorage.removeItem(KEYS.librarySyncPending);
}

export async function markLibrarySyncedForCurrentUser() {
  const user = await getCurrentUser();
  if (user?.id) {
    await AsyncStorage.setItem(KEYS.librarySyncedUserId, user.id);
  }
}

export async function hasPendingLibrarySync() {
  const [pending, user, syncedUserId, favorites, progress] = await Promise.all([
    AsyncStorage.getItem(KEYS.librarySyncPending),
    getCurrentUser(),
    AsyncStorage.getItem(KEYS.librarySyncedUserId),
    getFavoriteBooks(),
    getAllProgress(),
  ]);
  if (pending === '1') {
    return true;
  }
  return Boolean(
    user?.id &&
      syncedUserId !== user.id &&
      (favorites.length || progress.length),
  );
}

export async function clearLocalLibraryData() {
  await Promise.all([
    setMap<Book>(KEYS.books, {}),
    setMap<ReadingProgress>(KEYS.progress, {}),
    dropLegacyChapterStore(),
    clearLibrarySyncPending(),
  ]);
}

export async function saveBook(book: Book) {
  const books = await getMap<Book>(KEYS.books);
  const current = books[book.id];
  books[book.id] = {
    ...current,
    ...Object.fromEntries(
      Object.entries(book).filter(([, value]) => value !== undefined),
    ),
    isFavorite: book.isFavorite ?? current?.isFavorite,
    following: book.following ?? current?.following,
  };
  await setMap(KEYS.books, books);
}

export async function saveBooks(nextBooks: Book[]) {
  const books = await getMap<Book>(KEYS.books);
  nextBooks.forEach(book => {
    const current = books[book.id];
    books[book.id] = {
      ...current,
      ...Object.fromEntries(
        Object.entries(book).filter(([, value]) => value !== undefined),
      ),
      isFavorite: book.isFavorite ?? current?.isFavorite,
      following: book.following ?? current?.following,
    };
  });
  await setMap(KEYS.books, books);
}

export async function toggleFavorite(book: Book) {
  const books = await getMap<Book>(KEYS.books);
  const current = books[book.id];
  const next = {...book, isFavorite: !current?.isFavorite};
  books[book.id] = next;
  await setMap(KEYS.books, books);
  return next;
}

export async function removeBook(bookId: string) {
  const books = await getMap<Book>(KEYS.books);
  delete books[bookId];
  await setMap(KEYS.books, books);
}

export async function removeFavoriteBook(bookId: string) {
  const books = await getMap<Book>(KEYS.books);
  if (books[bookId]) {
    books[bookId] = {...books[bookId], isFavorite: false, following: false};
    await setMap(KEYS.books, books);
  }
}

const chapterCatalogs = new Map<string, Chapter[]>();
const savedCatalogs = new WeakSet<Chapter[]>();
let chapterWrite: Promise<unknown> = Promise.resolve();
function writeChapters<T>(operation: () => Promise<T>): Promise<T> {
  const write = chapterWrite.then(operation);
  chapterWrite = write.catch(() => undefined);
  return write;
}

export function saveChapter(chapter: Chapter) {
  return writeChapters(async () => {
    await dropLegacyChapterStore();
    const current = await getStoredChapter(chapter.id);
    const next = {
      ...current,
      ...chapter,
      content: chapter.content ?? current?.content,
      encryptedContent: chapter.encryptedContent ?? current?.encryptedContent,
      downloadedAt: chapter.downloadedAt ?? current?.downloadedAt,
    };
    const payloadStored = await writeChapterPayload(next);
    const metadata = stripChapterPayload(next, payloadStored);
    const ids = await getChapterIds();
    await Promise.all([
      AsyncStorage.setItem(chapterKey(chapter.id), JSON.stringify(metadata)),
      !ids.includes(chapter.id) && saveChapterIds([...ids, chapter.id]),
      saveBookChapterIds(chapter.bookId, [chapter.id]),
    ]);
    chapterCatalogs.delete(chapter.bookId);
  });
}

async function saveBookChapterIds(bookId: string, ids: string[]) {
  const key = `${KEYS.bookChapterIdsPrefix}${bookId}`;
  const current = await getJson<string[]>(key);
  const unique = new Set(current);
  for (const id of ids) unique.add(id);
  if (current && unique.size === current.length) return;
  await AsyncStorage.setItem(key, JSON.stringify([...unique]));
}

export function saveChapters(nextChapters: Chapter[]) {
  if (savedCatalogs.has(nextChapters)) {
    return Promise.resolve();
  }
  return writeChapters(async () => {
    // A duplicate request may have been queued while the first write was running.
    if (savedCatalogs.has(nextChapters)) return;
    await dropLegacyChapterStore();
    const ids = await getChapterIds();
    const nextIds = new Set(ids);
    const byBook = new Map<string, string[]>();
    for (let offset = 0; offset < nextChapters.length; offset += 200) {
      const batch = nextChapters.slice(offset, offset + 200);
      const rows = await AsyncStorage.multiGet(
        batch.map(chapter => chapterKey(chapter.id)),
      );
      const existing = new Map(rows);
      const pairs: [string, string][] = [];
      for (const chapter of batch) {
        let current: Chapter | undefined;
        try {
          current =
            JSON.parse(existing.get(chapterKey(chapter.id)) || 'null') ||
            undefined;
        } catch {}
        const next = {
          ...current,
          ...chapter,
          content: chapter.content ?? current?.content,
          encryptedContent:
            chapter.encryptedContent ?? current?.encryptedContent,
          downloadedAt: chapter.downloadedAt ?? current?.downloadedAt,
        };
        const payloadStored = await writeChapterPayload(next);
        nextIds.add(chapter.id);
        const key = chapterKey(chapter.id);
        const value = JSON.stringify(stripChapterPayload(next, payloadStored));
        if (existing.get(key) !== value) pairs.push([key, value]);
        const bookIds = byBook.get(chapter.bookId) || [];
        bookIds.push(chapter.id);
        byBook.set(chapter.bookId, bookIds);
      }
      if (pairs.length) await AsyncStorage.multiSet(pairs);
      // Let navigation, scrolling and the native loading indicator keep rendering.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    await Promise.all([
      nextIds.size !== ids.length && saveChapterIds([...nextIds]),
      ...Array.from(byBook, ([bookId, bookIds]) =>
        saveBookChapterIds(bookId, bookIds),
      ),
    ]);
    byBook.forEach((_ids, bookId) => chapterCatalogs.delete(bookId));
    savedCatalogs.add(nextChapters);
  });
}

export async function getOfflineBooks() {
  return Object.values(await getMap<Book>(KEYS.books));
}

export async function getFavoriteBooks() {
  return (await getOfflineBooks()).filter(
    book => book.isFavorite || book.following,
  );
}

export async function getHistoryBooks() {
  const [books, progress] = await Promise.all([
    getOfflineBooks(),
    getAllProgress(),
  ]);
  const progressByBook = new Map(progress.map(item => [item.bookId, item]));
  return books
    .filter(book => progressByBook.has(book.id))
    .sort((a, b) => {
      const aDate = progressByBook.get(a.id)?.updatedAt || '';
      const bDate = progressByBook.get(b.id)?.updatedAt || '';
      return bDate.localeCompare(aDate);
    });
}

export async function getOfflineChapter(chapterId: string) {
  return getStoredChapter(chapterId);
}

export async function getOfflineChapters(bookId: string) {
  const cached = chapterCatalogs.get(bookId);
  if (cached) {
    return cached;
  }
  const bookIds = await getJson<string[]>(
    `${KEYS.bookChapterIdsPrefix}${bookId}`,
  );
  const ids = bookIds || (await getChapterIds());
  const chapters: Chapter[] = [];
  for (let index = 0; index < ids.length; index += 200) {
    const batch = ids.slice(index, index + 200);
    const rows = await AsyncStorage.multiGet(batch.map(chapterKey));
    rows.forEach(([, value]) => {
      if (!value) {
        return;
      }
      try {
        const chapter = JSON.parse(value) as Chapter;
        if (chapter.bookId === bookId) {
          chapters.push(stripChapterPayload(chapter, false));
        }
      } catch (_err) {}
    });
  }
  chapters.sort((a, b) => a.index - b.index);
  if (!bookIds) {
    await saveBookChapterIds(
      bookId,
      chapters.map(chapter => chapter.id),
    );
  }
  chapterCatalogs.set(bookId, chapters);
  savedCatalogs.add(chapters);
  while (chapterCatalogs.size > 6) {
    chapterCatalogs.delete(chapterCatalogs.keys().next().value as string);
  }
  return chapters;
}

export async function deleteOfflineChapter(chapterId: string) {
  chapterCatalogs.clear();
  const ids = await getChapterIds();
  await Promise.all([
    AsyncStorage.removeItem(chapterKey(chapterId)),
    nativeChapterFileStorage?.deleteChapter(chapterId).catch(() => undefined),
    saveChapterIds(ids.filter(id => id !== chapterId)),
  ]);
}

// A replacement receives new chapter IDs. Do not mix both editions in
// the offline list or keep sending progress for chapters the server removed.
export async function forgetReplacedChapters(bookId: string) {
  await writeChapters(async () => {
    const chapters = await getOfflineChapters(bookId);
    const stale = new Set(chapters.map(item => item.id));
    chapterCatalogs.delete(bookId);
    savedCatalogs.delete(chapters);
    const ids = [...stale];
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      await AsyncStorage.multiRemove(batch.map(chapterKey));
      if (nativeChapterFileStorage) {
        await Promise.all(
          batch.map(id =>
            nativeChapterFileStorage.deleteChapter(id).catch(() => undefined),
          ),
        );
      }
    }
    await saveChapterIds((await getChapterIds()).filter(id => !stale.has(id)));
    await AsyncStorage.removeItem(KEYS.bookChapterIdsPrefix + bookId);
  });
  await progressWrite;
  await removeProgress(bookId);
  const tts = await getMap<TtsProgress>(KEYS.ttsProgress);
  for (const key of Object.keys(tts)) {
    if (key.startsWith(bookId + ':')) delete tts[key];
  }
  await setMap(KEYS.ttsProgress, tts);
}

let progressWrite: Promise<void> = Promise.resolve();

export function saveProgress(progress: ReadingProgress) {
  return saveProgressEntries([progress]);
}

export function saveProgressEntries(entries: ReadingProgress[]) {
  if (!entries.length) return Promise.resolve();
  const write = progressWrite.then(async () => {
    const all = await getMap<ReadingProgress>(KEYS.progress);
    let changed = false;
    for (const progress of entries) {
      const current = all[progress.bookId];
      if (current && current.updatedAt > progress.updatedAt) continue;
      all[progress.bookId] = progress;
      changed = true;
    }
    if (changed) await setMap(KEYS.progress, all);
  });
  progressWrite = write.catch(() => undefined);
  return write;
}

export async function removeProgress(bookId: string) {
  const all = await getMap<ReadingProgress>(KEYS.progress);
  delete all[bookId];
  await setMap(KEYS.progress, all);
}

export async function getProgress(bookId: string) {
  await progressWrite;
  return (await getMap<ReadingProgress>(KEYS.progress))[bookId];
}

export async function getAllProgress() {
  return Object.values(await getMap<ReadingProgress>(KEYS.progress));
}

function ttsProgressKey(bookId: string, chapterId: string) {
  return `${bookId}:${chapterId}`;
}

export async function saveTtsProgress(progress: TtsProgress) {
  const all = await getMap<TtsProgress>(KEYS.ttsProgress);
  all[ttsProgressKey(progress.bookId, progress.chapterId)] = progress;
  await setMap(KEYS.ttsProgress, all);
}

export async function getTtsProgress(bookId: string, chapterId: string) {
  return (await getMap<TtsProgress>(KEYS.ttsProgress))[
    ttsProgressKey(bookId, chapterId)
  ];
}

export async function removeTtsProgress(bookId: string, chapterId: string) {
  const all = await getMap<TtsProgress>(KEYS.ttsProgress);
  delete all[ttsProgressKey(bookId, chapterId)];
  await setMap(KEYS.ttsProgress, all);
}

export async function getSettings() {
  const raw = await AsyncStorage.getItem(KEYS.settings);
  return raw
    ? ({
        ...defaultSettings,
        ...(JSON.parse(raw) as Partial<ReaderSettings>),
      } as ReaderSettings)
    : defaultSettings;
}

export async function saveSettings(settings: ReaderSettings) {
  await AsyncStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export async function saveSession(token: string | undefined, user?: User) {
  await progressWrite;
  const previousUser = await getCurrentUser();
  const guestBooks =
    user && !previousUser ? await getMap<Book>(KEYS.books) : {};
  const guestProgress =
    user && !previousUser ? await getMap<ReadingProgress>(KEYS.progress) : {};
  if (token) {
    await storeAuthToken(token);
  }
  if (user) {
    const {id, name, avatar, level, exp, isactive} = user;
    await AsyncStorage.setItem(
      KEYS.currentUser,
      JSON.stringify({id, name, avatar, level, exp, isactive}),
    );
    const books = await getMap<Book>(KEYS.books);
    for (const [id, book] of Object.entries(guestBooks)) {
      const current = books[id];
      books[id] = {
        ...book,
        ...current,
        isFavorite: Boolean(book.isFavorite || current?.isFavorite),
      };
    }
    await setMap(KEYS.books, books);
    await saveProgressEntries(Object.values(guestProgress));
    await Promise.all([
      AsyncStorage.removeItem(`${KEYS.books}.guest`),
      AsyncStorage.removeItem(`${KEYS.progress}.guest`),
    ]);
  }
  clearAllScreenCaches();
}

export async function getCurrentUser() {
  const raw = await AsyncStorage.getItem(KEYS.currentUser);
  return raw ? (JSON.parse(raw) as User) : undefined;
}

export async function clearSession() {
  await progressWrite;
  await Promise.all([
    removeAuthToken(),
    AsyncStorage.removeItem(KEYS.currentUser),
  ]);
  clearAllScreenCaches();
}

export type LibrarySettings = {
  sort: 'latest' | 'recent' | 'alphabet' | 'added';
  showPreviews: boolean;
};

export const defaultLibrarySettings: LibrarySettings = {
  sort: 'recent',
  showPreviews: true,
};

export async function getLibrarySettings() {
  const raw = await AsyncStorage.getItem(KEYS.librarySettings);
  return raw
    ? ({...defaultLibrarySettings, ...JSON.parse(raw)} as LibrarySettings)
    : defaultLibrarySettings;
}

export async function saveLibrarySettings(settings: LibrarySettings) {
  await AsyncStorage.setItem(KEYS.librarySettings, JSON.stringify(settings));
}
