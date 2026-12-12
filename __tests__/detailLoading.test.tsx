import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {ActivityIndicator, Pressable, Text} from 'react-native';
import {DetailScreen} from '../src/screen/DetailScreen';
import {getBook, getChapters} from '../src/services/api';
import {clearAllScreenCaches} from '../src/services/screenCache';

jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: jest.fn()}),
}));
jest.mock('../src/services/useScreenReady', () => ({
  useScreenReady: () => true,
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/api', () => ({
  getBook: jest.fn(),
  getChapters: jest.fn(),
  addBookmark: jest.fn(),
}));
jest.mock('../src/services/storage', () => ({
  getOfflineBooks: jest.fn(async () => []),
  getOfflineChapters: jest.fn(async () => []),
  getProgress: jest.fn(async () => undefined),
  saveBook: jest.fn(async () => undefined),
}));
let tree: ReturnType<typeof renderer.create> | undefined;
it('reopens chapter 43 when the cached book and partial catalog still show chapter 7', async () => {
  const bookId = 'resume';
  jest.mocked(getBook).mockResolvedValue({id: bookId, title: 'Truyện', currentChapterId: '7'});
  jest.mocked(getChapters).mockResolvedValue([{bookId, id: '7', index: 7, title: 'Chương 7'}]);
  const navigate = jest.fn();
  await act(async () => {
    tree = renderer.create(<DetailScreen bookId={bookId} initialChapterId="43" setScreen={navigate} />);
  });
  const read = tree!.root.findAllByType(Pressable).find(button =>
    button.findAllByType(Text).some(label => label.props.children === 'Đọc'),
  );
  act(() => read!.props.onPress());
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({name: 'reader', bookId, chapterId: '43'}));
});
beforeEach(() => {
  clearAllScreenCaches();
  jest.clearAllMocks();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});
it('shows full book information before the chapter catalog finishes loading', async () => {
  jest.mocked(getBook).mockResolvedValue({
    id: 'detail-fast',
    title: 'Thông tin hiện ngay',
    description: 'Mô tả đầy đủ',
  });
  let finish!: (chapters: Awaited<ReturnType<typeof getChapters>>) => void;
  jest.mocked(getChapters).mockImplementation(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  act(() => {
    tree = renderer.create(
      <DetailScreen bookId="detail-fast" setScreen={jest.fn()} />,
    );
  });
  await act(async () => {
    for (let turn = 0; turn < 30; turn++) await Promise.resolve();
  });
  expect(
    tree!.root.findAllByType(Text).map(node => node.props.children),
  ).toContain('Mô tả đầy đủ');
  expect(tree!.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  await act(async () => {
    finish([
      {id: 'late', bookId: 'detail-fast', index: 5001, title: 'Chương 5001'},
    ]);
  });
  expect(getChapters).toHaveBeenCalledTimes(1);
});
