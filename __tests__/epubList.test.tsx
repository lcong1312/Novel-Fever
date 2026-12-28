import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {Pressable, Text, TextInput} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {EpubListScreen} from '../src/screen/EpubListScreen';
import {getFavoriteBooks, saveBook, saveSession} from '../src/services/storage';
import {
  saveExploreSection,
  loadExploreSnapshot,
} from '../src/services/exploreCache';
import {clearAllScreenCaches} from '../src/services/screenCache';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: jest.fn()}),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));

const originalFetch = global.fetch;
const http = jest.fn<typeof fetch>();
const navigate = jest.fn();
let tree: ReturnType<typeof renderer.create>;
const book = {
  id: 'macthu-book-7',
  name: 'Bến đò',
  author_name: 'An',
  chapter_count: 5,
  owner_name: 'Minh',
  can_delete: true,
  revision: 'v1',
};
const protectedBook = {
  id: 'macthu-book-4',
  name: 'Truyện chung',
  chapter_count: 18,
  can_delete: false,
};
function reply(data: unknown, status = 200, next: number | null = null) {
  return {
    status,
    ok: status === 200,
    json: async () => ({success: status === 200, data, pagination: {next}}),
  } as Response;
}
function action(label: string) {
  return tree.root
    .findAllByType(Pressable)
    .find(item => item.props.accessibilityLabel === label);
}
function visibleText() {
  return tree.root
    .findAllByType(Text)
    .map(item => React.Children.toArray(item.props.children).join(''))
    .join(' ');
}
function press(label: string) {
  act(() => {
    action(label)!.props.onPress();
  });
}
async function show(first = reply([book, protectedBook])) {
  http.mockResolvedValueOnce(first);
  await act(async () => {
    tree = renderer.create(<EpubListScreen setScreen={navigate} />);
  });
}
beforeEach(async () => {
  await AsyncStorage.clear();
  clearAllScreenCaches();
  await saveSession('admin', {id: '1', name: 'Admin', role: 1});
  global.fetch = http.mockReset();
  navigate.mockClear();
});
afterEach(() => {
  act(() => tree.unmount());
  global.fetch = originalFetch;
  jest.useRealTimers();
});

it('lists protected titles with no action, opens details and lets an admin cancel safely', async () => {
  await show();
  expect(http).toHaveBeenCalledWith(
    expect.stringContaining('/admin/epubs?page=1'),
    expect.objectContaining({
      headers: expect.objectContaining({Authorization: 'Bearer admin'}),
    }),
  );
  expect(visibleText()).toContain('Được bảo vệ');
  expect(action('Xóa Truyện chung')).toBeUndefined();
  const shared = tree.root
    .findAllByType(Pressable)
    .find(item =>
      item
        .findAllByType(Text)
        .some(child => child.props.children === protectedBook.name),
    );
  act(() => {
    shared!.props.onPress();
  });
  expect(navigate).toHaveBeenCalledWith({
    name: 'detail',
    bookId: protectedBook.id,
    backScreen: {name: 'epubList'},
  });
  press('Xóa Bến đò');
  expect(visibleText()).toContain('mọi tài khoản');
  press('Hủy');
  expect(action('Xóa truyện')).toBeUndefined();
  expect(http).toHaveBeenCalledTimes(1);
});

it('confirms only once, sends the selected revision and refreshes the library and results', async () => {
  const favorite = {id: book.id, title: book.name, isFavorite: true};
  await saveBook(favorite);
  saveExploreSection('books', [favorite]);
  await show();
  http
    .mockResolvedValueOnce(reply({book_id: book.id}))
    .mockResolvedValueOnce(reply([protectedBook]));
  press('Xóa Bến đò');
  const confirm = action('Xóa truyện')!.props.onPress;
  await act(async () => {
    await Promise.all([confirm(), confirm()]);
  });
  expect(http).toHaveBeenCalledTimes(3);
  expect(http).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining('/admin/epubs/' + book.id),
    expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({revision: 'v1'}),
      headers: expect.objectContaining({Authorization: 'Bearer admin'}),
    }),
  );
  expect(action('Xóa Bến đò')).toBeUndefined();
  expect(visibleText()).toContain('Đã xóa');
  expect(await getFavoriteBooks()).toEqual([]);
  expect(await loadExploreSnapshot()).toEqual({});
});

it('reloads a changed edition without deleting the local copy or retrying the deletion', async () => {
  await saveBook({id: book.id, title: book.name, isFavorite: true});
  await show();
  http
    .mockResolvedValueOnce(reply({}, 409))
    .mockResolvedValueOnce(
      reply([{...book, revision: 'v2', chapter_count: 7}]),
    );
  press('Xóa Bến đò');
  await act(async () => {
    await action('Xóa truyện')!.props.onPress();
  });
  expect(visibleText()).toContain('Truyện đã thay đổi');
  expect(action('Xóa Bến đò')).toBeDefined();
  expect(action('Xóa truyện')).toBeUndefined();
  expect(await getFavoriteBooks()).toHaveLength(1);
  expect(http).toHaveBeenCalledTimes(3);
});

it('clears the list and never sends a delete with a changed session', async () => {
  await show();
  press('Xóa Bến đò');
  await saveSession('reader', {id: '2', name: 'Reader'});
  await act(async () => {
    await action('Xóa truyện')!.props.onPress();
  });
  expect(http).toHaveBeenCalledTimes(1);
  expect(action('Xóa Bến đò')).toBeUndefined();
  expect(visibleText()).toContain('đăng nhập lại');
});

it('fetches the next page and resets the search to page one', async () => {
  jest.useFakeTimers();
  await show(reply([protectedBook], 200, 2));
  http.mockResolvedValueOnce(reply([book])).mockResolvedValueOnce(reply([]));
  const more = tree.root
    .findAllByType(Pressable)
    .find(item =>
      item
        .findAllByType(Text)
        .some(child => child.props.children === 'Tải thêm'),
    );
  await act(async () => {
    more!.props.onPress();
  });
  expect(http.mock.calls[1][0]).toEqual(expect.stringContaining('page=2'));
  expect(action('Xóa Bến đò')).toBeDefined();
  act(() => tree.root.findByType(TextInput).props.onChangeText(' Chưa có '));
  await act(async () => {
    jest.advanceTimersByTime(350);
  });
  expect(http.mock.calls[2][0]).toEqual(
    expect.stringContaining(
      'page=1&limit=20&q=' + encodeURIComponent('Chưa có'),
    ),
  );
  expect(visibleText()).toContain('Không tìm thấy');
});
