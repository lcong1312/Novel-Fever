import AsyncStorage from '@react-native-async-storage/async-storage';
import {demoBook, demoChapter} from '../data/demo';
import type {Book, Chapter, ReaderSettings, ReadingProgress, User} from '../types';

const KEYS = {
  books: 'novelfever.books',
  chapters: 'novelfever.chapters',
  progress: 'novelfever.progress',
  settings: 'novelfever.settings',
  authToken: 'novelfever.authToken',
  currentUser: 'novelfever.currentUser',
  librarySettings: 'novelfever.librarySettings',
};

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
  const raw = await AsyncStorage.getItem(key);
  return raw ? (JSON.parse(raw) as Record<string, T>) : {};
}

async function setMap<T>(key: string, value: Record<string, T>) {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function seedDemo() {
  const books = await getMap<Book>(KEYS.books);
  const chapters = await getMap<Chapter>(KEYS.chapters);
  if (!books[demoBook.id]) {
    books[demoBook.id] = {...demoBook, isFavorite: true};
    chapters[demoChapter.id] = {
      ...demoChapter,
      downloadedAt: new Date().toISOString(),
    };
    await Promise.all([
      setMap(KEYS.books, books),
      setMap(KEYS.chapters, chapters),
    ]);
  }
}

export async function saveBook(book: Book) {
  const books = await getMap<Book>(KEYS.books);
  books[book.id] = book;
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

export async function saveChapter(chapter: Chapter) {
  const chapters = await getMap<Chapter>(KEYS.chapters);
  chapters[chapter.id] = chapter;
  await setMap(KEYS.chapters, chapters);
}

export async function getOfflineBooks() {
  return Object.values(await getMap<Book>(KEYS.books));
}

export async function getFavoriteBooks() {
  return (await getOfflineBooks()).filter(book => book.isFavorite);
}

export async function getHistoryBooks() {
  const [books, progress] = await Promise.all([getOfflineBooks(), getAllProgress()]);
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
  return (await getMap<Chapter>(KEYS.chapters))[chapterId];
}

export async function getOfflineChapters(bookId: string) {
  return Object.values(await getMap<Chapter>(KEYS.chapters)).filter(
    chapter => chapter.bookId === bookId,
  );
}

export async function deleteOfflineChapter(chapterId: string) {
  const chapters = await getMap<Chapter>(KEYS.chapters);
  delete chapters[chapterId];
  await setMap(KEYS.chapters, chapters);
}

export async function saveProgress(progress: ReadingProgress) {
  const all = await getMap<ReadingProgress>(KEYS.progress);
  all[progress.bookId] = progress;
  await setMap(KEYS.progress, all);
}

export async function getProgress(bookId: string) {
  return (await getMap<ReadingProgress>(KEYS.progress))[bookId];
}

export async function getAllProgress() {
  return Object.values(await getMap<ReadingProgress>(KEYS.progress));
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
