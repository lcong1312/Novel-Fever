import React from 'react';
import {afterEach, beforeEach, it, expect, jest} from '@jest/globals';
import {NativeModules, Platform, Text, Pressable} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import DocumentPicker from 'react-native-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {EpubImport} from '../src/screen/EpubImport';
import {getChapters} from '../src/services/api';
import {getAnyScreenCache} from '../src/services/screenCache';
import {
  getFavoriteBooks,
  getOfflineChapters,
  saveChapter,
  saveSession,
} from '../src/services/storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
const original = global.fetch;
const http = jest.fn<typeof fetch>();
const pick = jest.mocked(DocumentPicker.pickSingle);
const originalPlatform = Platform.OS;
const nativeFiles = NativeModules.EpubFile;
const open = jest.fn();
const bookId = 'macthu-book-432';
const file = {
  name: 'Tập 1.epub',
  uri: 'content://path/book',
  type: 'application/epub+zip',
  size: 32768,
  fileCopyUri: null,
};
const preview = {
  key: 'job',
  title: 'Gió mùa',
  author: 'An',
  count: 4,
  existing: 2,
  action: 'replace',
};
function response(data: unknown) {
  return {
    status: 200,
    ok: true,
    json: async () => ({success: true, data}),
  } as Response;
}
let tree: ReturnType<typeof renderer.create>;
beforeEach(async () => {
  await AsyncStorage.clear();
  await saveSession('test-token', {id: '1', name: 'Reader'});
  global.fetch = http.mockReset();
  open.mockReset();
  pick.mockReset().mockResolvedValue(file);
  await act(async () => {
    tree = renderer.create(<EpubImport openLibrary={open} />);
  });
});
afterEach(() => {
  act(() => tree.unmount());
  NativeModules.EpubFile = nativeFiles;
  Platform.OS = originalPlatform;
  global.fetch = original;
});

async function press(label: string) {
  const button = tree.root
    .findAllByType(Pressable)
    .find(item =>
      item.findAllByType(Text).some(child => child.props.children === label),
    );
  expect(button).toBeDefined();
  await act(async () => {
    await button!.props.onPress();
  });
}

it('cancels a replacement without committing or changing bookmarks', async () => {
  http
    .mockResolvedValueOnce(response(preview))
    .mockResolvedValueOnce(response({}));
  await press('Import EPUB');
  expect(JSON.stringify(tree.toJSON())).toContain('cho tất cả người đọc');
  await press('Hủy');
  expect(http).toHaveBeenLastCalledWith(
    expect.stringContaining('/imports/epub/job'),
    expect.objectContaining({method: 'DELETE'}),
  );
  expect(await getFavoriteBooks()).toHaveLength(0);
  expect(open).not.toHaveBeenCalled();
});

it('lets Android users reselect a missing Recent file and sends only the private copy', async () => {
  Platform.OS = 'android';
  const uri = 'file:///cache/epub-uploads/sample.epub';
  const prepare = jest
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce({code: 'EPUB_NOT_FOUND'})
    .mockResolvedValueOnce(uri);
  const release = jest.fn<() => Promise<boolean>>().mockResolvedValue(true);
  NativeModules.EpubFile = {prepare, release};
  const append = jest.spyOn(FormData.prototype, 'append');
  try {
    await press('Import EPUB');
    expect(JSON.stringify(tree.toJSON())).toContain(
      'Tệp đã bị xóa hoặc di chuyển',
    );
    expect(http).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    http.mockResolvedValueOnce(response(preview));
    await press('Chọn lại tệp');
    expect(pick).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenCalledWith(file.uri);
    expect(append).toHaveBeenCalledWith('file', expect.objectContaining({uri}));
    expect(http).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(uri);
    expect(JSON.stringify(tree.toJSON())).toContain('Xác nhận thay');
  } finally {
    append.mockRestore();
  }
});

it('removes the temporary copy when uploading fails', async () => {
  const uri = 'file:///cache/epub-uploads/other.epub';
  const release = jest.fn<() => Promise<boolean>>().mockResolvedValue(true);
  NativeModules.EpubFile = {prepare: async () => uri, release};
  http.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press('Import EPUB');
  expect(release).toHaveBeenCalledWith(uri);
  expect(JSON.stringify(tree.toJSON())).toContain('Không thể kết nối máy chủ');
});

it.each([
  ['EPUB_PERMISSION', 'Không có quyền đọc tệp'],
  ['EPUB_TOO_LARGE', '50 MB'],
  ['EPUB_EMPTY', 'Tệp EPUB trống'],
])('blocks the upload and explains %s', async (code, message) => {
  NativeModules.EpubFile = {prepare: async () => Promise.reject({code})};
  await press('Import EPUB');
  expect(http).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain(message);
});

it('confirms the preview, drops the replaced offline and in-memory chapter lists and opens bookmarks', async () => {
  const old = {
    id: 'old',
    bookId,
    title: 'Cũ',
    index: 1,
    content: 'Old chapter',
  };
  await saveChapter(old);
  http
    .mockResolvedValueOnce(response([old]))
    .mockResolvedValueOnce(response(preview))
    .mockResolvedValueOnce(
      response({
        book: {
          id: bookId,
          name: preview.title,
          source: 'Import Epub',
          chapter_count: 4,
        },
      }),
    )
    .mockResolvedValueOnce(response([{id: 'new', name: 'Mới', index: 1}]));
  expect((await getChapters(bookId))[0].id).toBe('old');
  await press('Import EPUB');
  expect(http).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining('/imports/epub'),
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({Authorization: 'Bearer test-token'}),
      body: expect.any(FormData),
    }),
  );
  await press('Xác nhận thay');
  expect(http).toHaveBeenLastCalledWith(
    expect.stringContaining('/job/confirm'),
    expect.objectContaining({body: JSON.stringify({action: 'replace'})}),
  );
  expect(await getOfflineChapters(bookId)).toEqual([]);
  expect((await getChapters(bookId))[0].id).toBe('new');
  expect(await getFavoriteBooks()).toMatchObject([
    {id: bookId, source: 'Import Epub', chapterCount: 4},
  ]);
  expect(getAnyScreenCache('screen:library:state')).toEqual({tab: 'bookmark'});
  await press('Mở Tủ Truyện');
  expect(open).toHaveBeenCalledTimes(1);
});

it('does not submit an invalid file or a preview after switching accounts', async () => {
  pick.mockResolvedValueOnce({...file, name: 'notes.txt'});
  await press('Import EPUB');
  expect(http).not.toHaveBeenCalled();
  await press('Đóng');
  http.mockResolvedValueOnce(response(preview));
  await press('Import EPUB');
  await saveSession('other-token', {id: '2', name: 'Another'});
  await press('Xác nhận thay');
  expect(http).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tree.toJSON())).toContain('đã thay đổi');
});
