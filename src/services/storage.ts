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
  books: 'novelfever.books',
  chapters: 'novelfever.chapters',
  chapterIds: 'novelfever.chapterIds',
  chapterPrefix: 'novelfever.chapter.',
  progress: 'novelfever.progress',
  ttsProgress: 'novelfever.ttsProgress',
  settings: 'novelfever.settings',
  authToken: 'novelfever.authToken',
  currentUser: 'novelfever.currentUser',
  librarySettings: 'novelfever.librarySettings',
  librarySyncPending: 'novelfever.librarySyncPending',
  librarySyncedUserId: 'novelfever.librarySyncedUserId',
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

async function getMap<T>(key: string) {
  try {
    const raw = await AsyncStorage.getItem(key);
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
  await AsyncStorage.setItem(key, JSON.stringify(value));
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
  await AsyncStorage.setItem(KEYS.chapterIds, JSON.stringify([...new Set(ids)]));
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

async function getStoredChapterMetadata(chapterId: string) {
  return getJson<Chapter>(chapterKey(chapterId));
}

function stripChapterPayload(chapter: Chapter, payloadStored = false): Chapter {
  if (!payloadStored && Platform.OS !== 'android') {
    return chapter;
  }
  const {content, encryptedContent, ...metadata} = chapter;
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

export async function removeLegacyDemoData() {
  const [books, progress] = await Promise.all([
    getMap<Book>(KEYS.books),
    getMap<ReadingProgress>(KEYS.progress),
  ]);

  delete books[LEGACY_DEMO_BOOK_ID];
  delete progress[LEGACY_DEMO_BOOK_ID];

  await Promise.all([
    setMap(KEYS.books, books),
    deleteOfflineChapter(LEGACY_DEMO_CHAPTER_ID),
    dropLegacyChapterStore(),
    setMap(KEYS.progress, progress),
  ]);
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
    ...book,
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
      ...book,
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

export async function saveChapter(chapter: Chapter) {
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
    saveChapterIds([...ids, chapter.id]),
  ]);
}

export async function saveChapters(nextChapters: Chapter[]) {
  await dropLegacyChapterStore();
  const ids = await getChapterIds();
  const nextIds = [...ids];
  const pairs: [string, string][] = [];

  for (const chapter of nextChapters) {
    const current = await getStoredChapterMetadata(chapter.id);
    const next = {
      ...current,
      ...chapter,
      content: chapter.content ?? current?.content,
      encryptedContent: chapter.encryptedContent ?? current?.encryptedContent,
      downloadedAt: chapter.downloadedAt ?? current?.downloadedAt,
    };
    const payloadStored = await writeChapterPayload(next);
    nextIds.push(chapter.id);
    pairs.push([
      chapterKey(chapter.id),
      JSON.stringify(stripChapterPayload(next, payloadStored)),
    ]);
  }

  await Promise.all([
    pairs.length ? AsyncStorage.multiSet(pairs) : Promise.resolve(),
    saveChapterIds(nextIds),
  ]);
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
  const ids = await getChapterIds();
  const chapters: Chapter[] = [];
  for (let index = 0; index < ids.length; index += 100) {
    const batch = ids.slice(index, index + 100);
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
      } catch (_err) {
      }
    });
  }

  return chapters;
}

export async function deleteOfflineChapter(chapterId: string) {
  const ids = await getChapterIds();
  await Promise.all([
    AsyncStorage.removeItem(chapterKey(chapterId)),
    nativeChapterFileStorage?.deleteChapter(chapterId).catch(() => undefined),
    saveChapterIds(ids.filter(id => id !== chapterId)),
  ]);
}

export async function saveProgress(progress: ReadingProgress) {
  const all = await getMap<ReadingProgress>(KEYS.progress);
  all[progress.bookId] = progress;
  await setMap(KEYS.progress, all);
}

export async function removeProgress(bookId: string) {
  const all = await getMap<ReadingProgress>(KEYS.progress);
  delete all[bookId];
  await setMap(KEYS.progress, all);
}

export async function getProgress(bookId: string) {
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
  if (token) {
    await AsyncStorage.setItem(KEYS.authToken, token);
  }
  if (user) {
    await AsyncStorage.setItem(KEYS.currentUser, JSON.stringify(user));
  }
}

export async function getAuthToken() {
  return AsyncStorage.getItem(KEYS.authToken);
}

export async function getCurrentUser() {
  const raw = await AsyncStorage.getItem(KEYS.currentUser);
  return raw ? (JSON.parse(raw) as User) : undefined;
}

export async function clearSession() {
  await Promise.all([
    AsyncStorage.removeItem(KEYS.authToken),
    AsyncStorage.removeItem(KEYS.currentUser),
  ]);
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
