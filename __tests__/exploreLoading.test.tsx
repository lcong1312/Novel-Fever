import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Pressable, Text} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {ExploreScreen} from '../src/screen/ExploreScreen';
import {findBooks, getTopBoxes} from '../src/services/api';
import {clearAllScreenCaches} from '../src/services/screenCache';
import {
  getExploreSnapshot,
  saveExploreSection,
  loadExploreSnapshot,
  isExploreSectionFresh,
} from '../src/services/exploreCache';
import {setCatalogFreshness} from '../src/services/catalogFreshness';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/services/api', () => ({
  findBooks: jest.fn(),
  getTopBoxes: jest.fn(),
  addBookmark: jest.fn(),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/storage', () => ({
  removeLegacyDemoData: jest.fn(async () => undefined),
}));
let tree: ReturnType<typeof renderer.create> | undefined;
const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
const latest = [
  {id: 'latest', title: 'Truyện hiện ngay', descriptionPreview: 'Mô tả ngắn'},
];
beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  clearAllScreenCaches();
  await AsyncStorage.clear();
  jest.mocked(getTopBoxes).mockResolvedValue([]);
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  jest.useRealTimers();
});
async function renderExplore() {
  act(() => {
    tree = renderer.create(<ExploreScreen setScreen={jest.fn()} />);
  });
  await act(flush);
}
const texts = () =>
  tree!.root.findAllByType(Text).map(node => node.props.children);

it('shows the latest books while recommendations are still pending', async () => {
  let finish!: (value: Awaited<ReturnType<typeof findBooks>>) => void;
  jest.mocked(findBooks).mockImplementation(options =>
    options?.sort === '-vote_count'
      ? new Promise(resolve => {
          finish = resolve;
        })
      : Promise.resolve({books: latest, pagination: undefined}),
  );
  await renderExplore();
  expect(texts()).toContain('Truyện hiện ngay');
  expect(texts()).toContain('Mô tả ngắn');
  await act(async () => {
    finish({
      books: [{id: 'suggestion', title: 'Đề cử đến sau'}],
      pagination: undefined,
    });
    await flush();
  });
  expect(texts()).toContain('Đề cử đến sau');
});

it('retries only the failed section without discarding successful books', async () => {
  let failed = true;
  jest.mocked(findBooks).mockImplementation(async options => {
    if (options?.sort === '-vote_count' && failed)
      throw new Error('Khu vực đề cử lỗi');
    return {
      books: options?.sort ? [{id: 'fixed', title: 'Đề cử đã tải'}] : latest,
      pagination: undefined,
    };
  });
  await renderExplore();
  expect(texts()).toContain('Truyện hiện ngay');
  const retry = tree!.root
    .findAllByType(Pressable)
    .find(node =>
      node.findAllByType(Text).some(text => text.props.children === 'Thử lại'),
    );
  expect(retry).toBeDefined();
  failed = false;
  await act(async () => {
    retry!.props.onPress();
    await flush();
  });
  expect(texts()).toContain('Đề cử đã tải');
  expect(
    jest.mocked(findBooks).mock.calls.filter(([options]) => !options?.sort),
  ).toHaveLength(1);
});

it('does not extend server cache lifetime or persist personal bookmark/progress fields', async () => {
  const books = setCatalogFreshness(
    [
      {
        ...latest[0],
        following: true,
        isFavorite: true,
        currentChapterId: 'private',
      },
    ],
    5000,
  );
  saveExploreSection('books', books);
  const deadline = getExploreSnapshot().books!.expiresAt;
  await flush();
  clearAllScreenCaches();
  await loadExploreSnapshot();
  expect(getExploreSnapshot().books!.books[0].following).toBeUndefined();
  expect(getExploreSnapshot().books!.books[0].currentChapterId).toBeUndefined();
  expect(getExploreSnapshot().books!.expiresAt).toBe(deadline);
  jest.advanceTimersByTime(5001);
  expect(isExploreSectionFresh('books')).toBe(false);
});

it('renders a saved snapshot immediately while its expired sections refresh', async () => {
  saveExploreSection('books', latest);
  await flush();
  clearAllScreenCaches();
  jest.advanceTimersByTime(30001);
  jest.mocked(findBooks).mockImplementation(() => new Promise(() => undefined));
  await renderExplore();
  expect(texts()).toContain('Truyện hiện ngay');
  expect(findBooks).toHaveBeenCalledTimes(2);
});
