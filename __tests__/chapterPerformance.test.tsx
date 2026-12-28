import React from 'react';
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {FlatList, Pressable} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {ChapterList} from '../src/screen/ChapterList';
import {ChapterDrawer} from '../src/screen/ChapterDrawer';
import {LoadingState} from '../src/screen/LoadingState';
import {useScreenReady} from '../src/services/useScreenReady';
import {
  getOfflineChapter,
  getOfflineChapters,
  saveChapter,
  saveChapters,
} from '../src/services/storage';
import type {Chapter} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/services/useScreenReady', () => ({
  useScreenReady: jest.fn(() => false),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));

const catalog = (bookId: string, count: number): Chapter[] =>
  Array.from({length: count}, (_, index) => ({
    id: `${bookId}-chapter-${index}`,
    bookId,
    index: index + 1,
    title: `Chương ${index + 1}`,
  }));
let tree: ReturnType<typeof renderer.create> | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe('large chapter catalogs', () => {
  it('opens the drawer shell and loading state before rendering chapter rows', () => {
    jest.mocked(useScreenReady).mockReturnValue(false);
    const chapters = catalog('drawer', 10000);
    const close = jest.fn();
    act(() => {
      tree = renderer.create(
        <ChapterDrawer
          chapters={chapters}
          chapterId={chapters[0].id}
          loading={false}
          onClose={close}
          onSelect={jest.fn()}
        />,
      );
    });
    expect(tree!.root.findAllByType(LoadingState)).toHaveLength(1);
    expect(tree!.root.findAllByType(FlatList)).toHaveLength(0);
    const button = tree!.root
      .findAllByType(Pressable)
      .find(node => node.props.accessibilityRole === 'button');
    act(() => button!.props.onPress());
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('renders only a small window of a ten-thousand-chapter catalog', () => {
    const chapters = catalog('large', 10000);
    const select = jest.fn();
    act(() => {
      tree = renderer.create(
        <ChapterList
          chapters={chapters}
          currentChapterId={chapters[0].id}
          onSelect={select}
        />,
      );
    });
    const rows = tree!.root.findAllByType(Pressable);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(100);
    act(() => rows[0].props.onPress());
    expect(select).toHaveBeenCalledWith(chapters[0]);
  });
  it('can jump directly to a late current chapter with known row positions', () => {
    const chapters = catalog('late', 10000);
    act(() => {
      tree = renderer.create(
        <ChapterList
          chapters={chapters}
          currentChapterId={chapters[8500].id}
          onSelect={jest.fn()}
          scrollToCurrent
        />,
      );
    });
    const list = tree!.root.findByType(FlatList);
    expect(list.props.initialScrollIndex).toBe(8500);
    expect(list.props.getItemLayout(chapters, 8500)).toEqual({
      index: 8500,
      length: 76,
      offset: 8500 * 76,
    });
  });
});

describe('bulk offline metadata', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });
  it('saves a thousand chapter records in batches and preserves downloaded content', async () => {
    const chapters = catalog('bulk', 1000);
    await saveChapter({
      ...chapters[0],
      content: 'Nội dung đã tải',
      downloadedAt: '2026-12-09T00:00:00.000Z',
    });
    jest.mocked(AsyncStorage.getItem).mockClear();
    await saveChapters(chapters);
    expect(jest.mocked(AsyncStorage.getItem).mock.calls.length).toBeLessThan(
      20,
    );
    expect(await getOfflineChapters('bulk')).toHaveLength(1000);
    expect((await getOfflineChapter(chapters[0].id))?.content).toBe(
      'Nội dung đã tải',
    );
  });
  it('coalesces simultaneous catalog saves and skips unchanged metadata on refresh', async () => {
    const chapters = catalog('refresh', 1000);
    const chapterWrites = () =>
      jest.mocked(AsyncStorage.multiSet).mock.calls
        .flatMap(([pairs]) => pairs)
        .filter(([key]) => key.startsWith('novelfever.macthu.v1.chapter.'));
    jest.mocked(AsyncStorage.multiSet).mockClear();
    await Promise.all([saveChapters(chapters), saveChapters(chapters)]);
    expect(chapterWrites()).toHaveLength(1000);
    jest.mocked(AsyncStorage.multiSet).mockClear();
    await saveChapters(chapters.map(chapter => ({...chapter})));
    expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
    await saveChapters([
      ...chapters,
      {...chapters[0], id: 'new-chapter', index: 1001},
    ]);
    expect(chapterWrites().map(([key]) => key)).toEqual([
      'novelfever.macthu.v1.chapter.new-chapter',
    ]);
    expect(await getOfflineChapters('refresh')).toHaveLength(1001);
  });
});
