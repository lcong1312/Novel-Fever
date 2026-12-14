import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {FlatList, Pressable, Text} from 'react-native';
import {RankingScreen} from '../src/screen/RankingScreen';
import {BookListScreen} from '../src/screen/BookListScreen';
import {TopAction} from '../src/screen/common';
import {findBooks, getRankings} from '../src/services/api';
import {clearAllScreenCaches} from '../src/services/screenCache';

jest.mock('../src/services/api', () => ({
  findBooks: jest.fn(),
  getRankings: jest.fn(),
  getBookOptions: async () => ({
    data: {facets: {genre: ['Tiên Hiệp'], school: ['Hệ Thống']}},
  }),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: jest.fn()}),
}));
let tree: ReturnType<typeof renderer.create> | undefined;
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const result = (id: string, next: number | null = null) => ({
  books: [{id, title: id}],
  pagination: {next},
});
beforeEach(() => {
  clearAllScreenCaches();
  jest.clearAllMocks();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});
function press(label: string) {
  const button = tree!.root
    .findAllByType(Pressable)
    .find(node =>
      node.findAllByType(Text).some(text => text.props.children === label),
    );
  expect(button).toBeDefined();
  act(() => button!.props.onPress());
}
const ids = () =>
  tree!.root
    .findByType(FlatList)
    .props.data.map((book: {id: string}) => book.id);

it('keeps ranking tabs isolated and rejects an old page after switching away and back', async () => {
  let finishOld!: (value: Awaited<ReturnType<typeof getRankings>>) => void;
  jest.mocked(getRankings).mockImplementation(async options => {
    if (options?.type === 'views' && options.page === 2)
      return new Promise(resolve => {
        finishOld = resolve;
      });
    return result(
      options?.type || 'views',
      options?.type === 'views' ? 2 : null,
    );
  });
  act(() => {
    tree = renderer.create(<RankingScreen setScreen={jest.fn()} />);
  });
  await act(flush);
  act(() => {
    tree!.root.findByType(FlatList).props.onEndReached();
    tree!.root.findByType(FlatList).props.onEndReached();
  });
  expect(getRankings).toHaveBeenCalledTimes(2);
  press('Đề cử');
  await act(flush);
  expect(ids()).toEqual(['votes']);
  press('Xem nhiều');
  await act(flush);
  expect(ids()).toEqual(['views']);
  await act(async () => {
    finishOld(result('obsolete'));
    await flush();
  });
  expect(ids()).toEqual(['views']);
  expect(
    jest
      .mocked(getRankings)
      .mock.calls.filter(
        ([options]) => options?.type === 'views' && options.page === 1,
      ),
  ).toHaveLength(1);
});

it('caches book lists per filter and sends a single valid sorting criterion', async () => {
  jest
    .mocked(findBooks)
    .mockImplementation(async options => result(options?.sort || 'default'));
  act(() => {
    tree = renderer.create(<BookListScreen setScreen={jest.fn()} />);
  });
  await act(flush);
  const chooseSort = async (label: string) => {
    const filter = tree!.root
      .findAllByType(TopAction)
      .find(node => node.props.icon === 'filter');
    act(() => filter!.props.onPress());
    press(label);
    press('Gửi');
    await act(flush);
  };
  expect(ids()).toEqual(['-new_chap_at']);
  await chooseSort('Lượt đọc');
  expect(ids()).toEqual(['-view_count']);
  await chooseSort('Mới lên chương');
  expect(ids()).toEqual(['-new_chap_at']);
  expect(
    jest.mocked(findBooks).mock.calls.map(([options]) => options?.sort),
  ).toEqual(['-new_chap_at', '-view_count']);
});
it('combines catalog facets, disjoint chapter ranges and overlapping date windows', async () => {
  jest.mocked(findBooks).mockResolvedValue(result('book'));
  act(() => {
    tree = renderer.create(<BookListScreen setScreen={jest.fn()} />);
  });
  await act(flush);
  const filter = tree!.root
    .findAllByType(TopAction)
    .find(node => node.props.icon === 'filter');
  act(() => filter!.props.onPress());
  await act(flush);
  for (const label of [
    'Tiên Hiệp',
    'Hệ Thống',
    '< 300',
    '> 1000',
    'Trong 1 tuần',
    'Trong 1 tháng',
  ])
    press(label);
  press('Gửi');
  await act(flush);
  expect(findBooks).toHaveBeenLastCalledWith(
    expect.objectContaining({
      page: 1,
      filters: expect.objectContaining({
        genre: 'Tiên Hiệp',
        school: 'Hệ Thống',
        chapter: '0,299,1001,2147483647',
        date: 30,
      }),
    }),
  );
});
