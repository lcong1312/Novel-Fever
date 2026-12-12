import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {FlatList, Pressable} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {ContentsScreen} from '../src/screen/ContentsScreen';
import {
  NavigationProvider,
  type NavigationActions,
} from '../src/services/NavigationContext';
import type {Screen} from '../src/types';
import {getChapters} from '../src/services/api';
import {
  clearAllScreenCaches,
  patchScreenCache,
} from '../src/services/screenCache';
import {getOfflineChapters} from '../src/services/storage';

jest.mock('../src/services/useScreenReady', () => ({
  useScreenReady: () => true,
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/storage', () => ({
  getOfflineChapters: jest.fn(async () => []),
  saveChapters: jest.fn(async () => undefined),
}));
jest.mock('../src/services/api', () => ({
  getChapters: jest.fn(async () => [
    {id: 'chapter-1', bookId: 'contents-test', title: 'Một', index: 1},
    {id: 'chapter-2', bookId: 'contents-test', title: 'Hai', index: 2},
  ]),
}));
let tree: ReturnType<typeof renderer.create> | undefined;
function withNavigation(content: React.ReactElement) {
  return (
    <NavigationProvider
      value={{
        navigate: jest.fn(),
        replace: jest.fn(),
        goBack: () => true,
        returnToReader: jest.fn(),
        registerBackHandler: () => () => undefined,
      }}>
      {content}
    </NavigationProvider>
  );
}
beforeEach(() => {
  clearAllScreenCaches();
  jest.clearAllMocks();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

it.each([6, 8500])(
  'highlights the current chapter at index %i and opens it at the top instead of restoring an old list position',
  async index => {
    const chapters = Array.from({length: 10000}, (_, position) => ({
      id: `chapter-${position}`,
      bookId: 'current-chapter',
      index: position + 1,
      title: `Chương ${position + 1}`,
    }));
    jest.mocked(getChapters).mockResolvedValueOnce(chapters);
    patchScreenCache('screen:contents:current-chapter', {
      chapters,
      ascending: true,
      scrollIndex: 100,
    });
    await act(async () => {
      tree = renderer.create(
        withNavigation(
          <ContentsScreen
            bookId="current-chapter"
            backScreen={{
              name: 'reader',
              bookId: 'current-chapter',
              chapterId: chapters[index].id,
            }}
            setScreen={jest.fn()}
          />,
        ),
      );
    });
    const list = tree!.root.findByType(FlatList);
    expect(list.props.initialScrollIndex).toBe(index);
    const row = tree!.root
      .findAllByType(Pressable)
      .find(
        node =>
          node.props.accessibilityLabel ===
          `Chương ${index + 1}: Chương ${index + 1}`,
      );
    expect(row?.props.accessibilityState).toEqual({selected: true});
    expect(list.props.data).toHaveLength(10000);
    const sort = tree!.root
      .findAllByType(Pressable)
      .find(node =>
        node.props.children?.some?.(
          (child: {props?: {children?: string}}) =>
            child?.props?.children === 'Cũ nhất',
        ),
      );
    expect(sort).toBeDefined();
    act(() => sort!.props.onPress());
    expect(tree!.root.findByType(FlatList).props.initialScrollIndex).toBe(
      9999 - index,
    );
  },
);

it('positions the current chapter after the full catalog arrives following an incomplete offline catalog', async () => {
  let finishCatalog!: (
    chapters: Awaited<ReturnType<typeof getChapters>>,
  ) => void;
  const chapters = Array.from({length: 480}, (_, index) => ({
    id: `async-${index}`,
    bookId: 'async',
    index: index + 1,
    title: `Chương ${index + 1}`,
  }));
  jest.mocked(getOfflineChapters).mockResolvedValueOnce(chapters.slice(0, 3));
  jest.mocked(getChapters).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishCatalog = resolve;
      }),
  );
  await act(async () => {
    tree = renderer.create(
      withNavigation(
        <ContentsScreen
          bookId="async"
          backScreen={{name: 'reader', bookId: 'async', chapterId: 'async-250'}}
          setScreen={jest.fn()}
        />,
      ),
    );
  });
  const initialList = tree!.root.findByType(FlatList);
  expect(initialList.props.data).toHaveLength(3);
  await act(async () => {
    finishCatalog(chapters);
  });
  const loadedList = tree!.root.findByType(FlatList);
  expect(loadedList).not.toBe(initialList);
  expect(loadedList.props.initialScrollIndex).toBe(250);
  expect(
    tree!.root
      .findAllByType(Pressable)
      .find(node => node.props.accessibilityLabel === 'Chương 251: Chương 251')
      ?.props.accessibilityState,
  ).toEqual({selected: true});
});

it('gives the selected chapter a return destination pointing to book details', async () => {
  const origin: Screen = {
    name: 'reader',
    bookId: 'contents-test',
    chapterId: 'chapter-1',
    backScreen: {name: 'detail', bookId: 'contents-test'},
  };
  const navigate = jest.fn<(screen: Screen) => void>();
  const goBack = jest.fn<NavigationActions['goBack']>(() => true);
  const actions: NavigationActions = {
    navigate,
    goBack,
    replace: jest.fn(),
    returnToReader: jest.fn(),
    registerBackHandler: () => () => undefined,
  };
  await act(async () => {
    tree = renderer.create(
      <NavigationProvider value={actions}>
        <ContentsScreen
          bookId="contents-test"
          backScreen={origin}
          setScreen={navigate}
        />
      </NavigationProvider>,
    );
  });
  const selected = tree!.root
    .findAllByType(Pressable)
    .find(node => node.props.accessibilityLabel === 'Chương 2: Hai');
  expect(selected).toBeDefined();
  act(() => selected!.props.onPress());
  expect(navigate).toHaveBeenCalledWith({
    name: 'reader',
    bookId: 'contents-test',
    chapterId: 'chapter-2',
    backScreen: {name: 'detail', bookId: 'contents-test'},
  });
  const close = tree!.root
    .findAllByType(Pressable)
    .find(node => node.props.accessibilityLabel === 'Quay lại');
  act(() => close!.props.onPress());
  expect(goBack).toHaveBeenCalledWith(origin);
  expect(navigate).toHaveBeenCalledTimes(1);
});
