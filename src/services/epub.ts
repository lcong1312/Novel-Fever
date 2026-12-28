import {NativeModules} from 'react-native';
import {API_CONFIG} from '../config';
import {
  type AdminEpubBook,
  deleteEpubBook,
  normalizeBook,
  invalidateChapterCatalog,
} from './api';
import {clearExploreSnapshot} from './exploreCache';
import {clearAllScreenCaches, setScreenCache} from './screenCache';
import {
  getAuthToken,
  saveBook,
  removeBook,
  forgetReplacedChapters,
} from './storage';

export async function confirmEpubDeletion(token: string, book: AdminEpubBook) {
  if (!token || (await getAuthToken()) !== token) {
    throw Object.assign(new Error('Phiên đăng nhập đã thay đổi.'), {
      status: 401,
    });
  }
  await deleteEpubBook(token, book);
  invalidateChapterCatalog(book.id);
  clearAllScreenCaches();
  // A local cache error cannot undo the deletion already committed by the server.
  await Promise.allSettled([
    clearExploreSnapshot(),
    forgetReplacedChapters(book.id),
    removeBook(book.id),
  ]);
}

export type ImportPreview = {
  key: string;
  title: string;
  author: string;
  count: number;
  existing: number;
  action: 'create' | 'append' | 'replace' | 'keep';
};

async function send<T>(
  token: string,
  suffix: string,
  body?: FormData | string,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 150000);
  try {
    const response = await fetch(
      API_CONFIG.baseUrl + '/imports/epub' + suffix,
      {
        method: body ? 'POST' : 'DELETE',
        headers: {
          ...API_CONFIG.headers,
          Authorization: 'Bearer ' + token,
          ...(typeof body === 'string'
            ? {'Content-Type': 'application/json'}
            : {}),
        },
        body,
        signal: controller.signal,
      },
    );
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      if (response.status === 401)
        throw new Error('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
      if (response.status === 404 && !suffix)
        throw new Error('Máy chủ chưa cập nhật chức năng Import EPUB.');
      throw new Error(
        result?.message || 'Không thể nhập EPUB. Vui lòng thử lại.',
      );
    }
    return result.data as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(
        'Quá thời gian chờ. Hãy kiểm tra Tủ Truyện trước khi thử lại.',
      );
    if (error instanceof TypeError)
      throw new Error('Không thể kết nối máy chủ. Hãy kiểm tra mạng.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

type EpubFile = {
  prepare(uri: string): Promise<string>;
  release(uri: string): Promise<boolean>;
};

async function prepareFile(files: EpubFile, uri: string) {
  try {
    return await files.prepare(uri);
  } catch (err) {
    switch ((err as {code?: string})?.code) {
      case 'EPUB_NOT_FOUND':
        throw new Error(
          'Tệp đã bị xóa hoặc di chuyển. Hãy chọn lại tệp EPUB từ thư mục chứa truyện thay vì mục Gần đây.',
        );
      case 'EPUB_PERMISSION':
        throw new Error(
          'Không có quyền đọc tệp. Hãy lưu EPUB vào thư mục Tải xuống rồi chọn lại.',
        );
      case 'EPUB_EMPTY':
        throw new Error('Tệp EPUB trống. Hãy tải lại tệp rồi thử lại.');
      case 'EPUB_TOO_LARGE':
        throw new Error('Chỉ hỗ trợ EPUB tối đa 50 MB.');
      default:
        throw new Error(
          'Không đọc được EPUB. Hãy kiểm tra dung lượng trống và chọn tệp đã tải về thiết bị.',
        );
    }
  }
}

export async function previewEpub(
  token: string,
  file: {uri: string; name: string | null; size: number | null},
) {
  if (file.name && !/\.epub$/i.test(file.name))
    throw new Error('Vui lòng chọn tệp có đuôi .epub.');
  if ((file.size || 0) > 50 * 1024 * 1024)
    throw new Error('Chỉ hỗ trợ EPUB tối đa 50 MB.');
  const files = NativeModules.EpubFile as EpubFile | undefined;
  const uri = files ? await prepareFile(files, file.uri) : file.uri;
  try {
    const form = new FormData();
    form.append('file', {uri, name: 'book.epub', type: 'application/epub+zip'});
    return await send<ImportPreview>(token, '', form);
  } finally {
    if (files) await files.release(uri).catch(() => undefined);
  }
}

export function cancelEpub(token: string, preview: ImportPreview) {
  return send(token, '/' + encodeURIComponent(preview.key)).catch(
    () => undefined,
  );
}

export async function confirmEpub(token: string, preview: ImportPreview) {
  if ((await getAuthToken()) !== token)
    throw new Error('Phiên đăng nhập đã thay đổi. Hãy chọn lại tệp.');
  const data = await send<{book: Record<string, unknown>}>(
    token,
    '/' + encodeURIComponent(preview.key) + '/confirm',
    JSON.stringify({action: preview.action}),
  );
  const book = normalizeBook(data.book);
  invalidateChapterCatalog(book.id);
  clearAllScreenCaches();
  if ((await getAuthToken()) !== token) return;
  setScreenCache('screen:library:state', {tab: 'bookmark'});
  // If local storage is full, bookmarks are still available from the server.
  if (preview.action === 'replace')
    await forgetReplacedChapters(book.id).catch(() => undefined);
  await saveBook({...book, isFavorite: true}).catch(() => undefined);
}
