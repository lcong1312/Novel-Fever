import {beforeEach, expect, it, jest} from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getAllProgress,
  getProgress,
  saveProgress,
  saveProgressEntries,
  saveSession,
  clearSession,
  saveBook,
  saveBooks,
  getOfflineBooks,
} from '../src/services/storage';
import {normalizeBook} from '../src/services/api';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('merges compact cards without losing full descriptions or private library state', async () => {
  await saveBook({
    id: 'compact',
    title: 'Tên truyện',
    description: 'Mô tả đầy đủ đã lưu',
    isFavorite: true,
    following: true,
  });
  await saveBook(
    normalizeBook({
      id: 'compact',
      title: 'Tên truyện mới',
      description_preview: 'Mô tả ngắn',
    }),
  );
  await saveBooks([
    normalizeBook({id: 'compact', title: 'Tên truyện mới', view_count: 0}),
  ]);
  const book = (await getOfflineBooks()).find(item => item.id === 'compact');
  expect(book).toMatchObject({
    description: 'Mô tả đầy đủ đã lưu',
    isFavorite: true,
    following: true,
    viewCount: 0,
  });
});

it('preserves every book when remote reading entries are saved concurrently', async () => {
  await Promise.all(
    ['macthu-book-1', 'macthu-book-2', 'macthu-book-3'].map(bookId =>
      saveProgress({
        bookId,
        chapterId: `${bookId}-chapter`,
        scrollOffset: 512,
        scrollPercent: 0.42,
        updatedAt: '2026-12-09T00:00:00.000Z',
      }),
    ),
  );
  expect(await getAllProgress()).toHaveLength(3);
});

it('keeps a newer local position when a stale remote response arrives', async () => {
  const progress = {
    bookId: 'macthu-book-1',
    chapterId: 'macthu-chapter-4',
    scrollOffset: 1500,
    scrollPercent: 0.7,
    updatedAt: '2026-12-09T01:00:00.000Z',
  };
  await saveProgress(progress);
  await saveProgress({
    ...progress,
    scrollOffset: 10,
    updatedAt: '2026-12-09T00:00:00.000Z',
  });
  expect(await getProgress(progress.bookId)).toEqual(progress);
});

it('keeps account histories separate and carries guest reading into the first login', async () => {
  const progress = {
    bookId: 'macthu-book-1',
    chapterId: 'macthu-chapter-4',
    scrollOffset: 1500,
    updatedAt: '2026-12-09T01:00:00.000Z',
  };
  await saveProgress(progress);
  await saveSession('token-a', {id: 'account-a', name: 'Reader A'});
  expect(await getProgress(progress.bookId)).toEqual(progress);
  await clearSession();
  await saveSession('token-b', {id: 'account-b', name: 'Reader B'});
  expect(await getAllProgress()).toHaveLength(0);
  await clearSession();
  await saveSession('token-a', {id: 'account-a', name: 'Reader A'});
  expect(await getProgress(progress.bookId)).toEqual(progress);
});

it('merges a batch with concurrent reader updates and writes it once', async () => {
  const latest = {
    bookId: 'a', chapterId: '43', scrollOffset: 20,
    updatedAt: '2026-12-13T02:00:00.000Z',
  };
  const earlier = {...latest, chapterId: '7', updatedAt: '2026-12-13T01:00:00.000Z'};
  const write = jest.mocked(AsyncStorage.setItem);
  write.mockClear();
  await Promise.all([
    saveProgress(latest),
    saveProgressEntries([earlier, {...earlier, bookId: 'b'}, {...latest, bookId: 'b'}]),
  ]);
  expect(write).toHaveBeenCalledTimes(2);
  expect(await getProgress('a')).toEqual(latest);
  expect(await getProgress('b')).toEqual({...latest, bookId: 'b'});
});
