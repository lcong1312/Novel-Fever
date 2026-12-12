import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {
  usePagedBooks,
  type BookPage,
  type PagedBooksCache,
} from '../src/services/usePagedBooks';
import {
  clearAllScreenCaches,
  getAnyScreenCache,
  setScreenCache,
} from '../src/services/screenCache';
import {setCatalogFreshness} from '../src/services/catalogFreshness';

let tree: ReturnType<typeof renderer.create> | undefined;
let list: ReturnType<typeof usePagedBooks>;
function Harness({
  query,
  load,
}: {
  query: string;
  load: (page: number) => Promise<BookPage>;
}) {
  list = usePagedBooks(`paged:${query}`, load);
  return null;
}
const page = (id: string, next: number | null = null): BookPage => ({
  books: [{id, title: id}],
  pagination: {next},
});
const flush = async () => {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
};
beforeEach(() => {
  clearAllScreenCaches();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});
async function mount(load: (page: number) => Promise<BookPage>, query = 'a') {
  act(() => {
    tree = renderer.create(<Harness query={query} load={load} />);
  });
  await act(flush);
}

it('keeps expired cached rows while refreshing and after a refresh failure', async () => {
  setScreenCache<PagedBooksCache>('paged:a', {
    books: page('saved').books,
    expiresAt: 0,
    page: 1,
    hasNextPage: true,
  });
  let fail!: (error: Error) => void;
  const load = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    )
    .mockResolvedValue(page('updated'));
  await mount(load);
  expect(list.books[0].id).toBe('saved');
  expect(list.refreshing).toBe(true);
  await act(async () => {
    fail(new Error('Offline'));
    await flush();
  });
  expect(list.books[0].id).toBe('saved');
  expect(list.error).toBe('Offline');
  await act(async () => {
    await list.refresh();
  });
  expect(list.books[0].id).toBe('updated');
  expect(list.error).toBe('');
});

it('locks repeated end-reached events synchronously and deduplicates page boundaries', async () => {
  let finish!: (value: BookPage) => void;
  const load = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockResolvedValueOnce(page('one', 2))
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
  await mount(load);
  act(() => {
    void list.loadMore();
    void list.loadMore();
  });
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => {
    finish({
      books: [
        {id: 'one', title: 'one updated'},
        {id: 'two', title: 'two'},
      ],
      pagination: {next: null},
    });
    await flush();
  });
  expect(list.books.map(book => book.id)).toEqual(['one', 'two']);
  expect(list.books[0].title).toBe('one updated');
  expect(list.page).toBe(2);
});

it('rejects an old page after switching A to B and back to cached A', async () => {
  let finishOld!: (value: BookPage) => void;
  const loadA = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockResolvedValueOnce(page('a', 2))
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValue(page('a-new', null));
  const loadB = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockResolvedValue(page('b'));
  await mount(loadA);
  act(() => {
    void list.loadMore();
  });
  await act(async () => {
    tree!.update(<Harness query="b" load={loadB} />);
    await flush();
  });
  await act(async () => {
    tree!.update(<Harness query="a" load={loadA} />);
    await flush();
  });
  expect(list.books.map(book => book.id)).toEqual(['a']);
  await act(async () => {
    finishOld(page('obsolete'));
    await flush();
  });
  expect(list.books.map(book => book.id)).toEqual(['a']);
  expect(list.page).toBe(1);
  await act(async () => {
    await list.loadMore();
  });
  expect(list.books.map(book => book.id)).toEqual(['a', 'a-new']);
});

it('lets a failed page retry without resetting or refetching page one', async () => {
  const load = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockResolvedValueOnce(page('one', 2))
    .mockRejectedValueOnce(new Error('Page failed'))
    .mockResolvedValueOnce(page('two'));
  await mount(load);
  await act(async () => {
    await list.loadMore();
  });
  expect(list.books[0].id).toBe('one');
  expect(list.moreError).toBe('Page failed');
  await act(async () => {
    await list.loadMore();
  });
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => {
    await list.retryMore();
  });
  expect(load.mock.calls.map(([number]) => number)).toEqual([1, 2, 2]);
  expect(list.books.map(book => book.id)).toEqual(['one', 'two']);
});

it('does not extend the oldest page TTL when appending and blocks pagination during refresh', async () => {
  const first = page('one', 2);
  setCatalogFreshness(first.books, 1000);
  let refreshDone!: (value: BookPage) => void;
  const load = jest
    .fn<(page: number) => Promise<BookPage>>()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(page('two', 3))
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          refreshDone = resolve;
        }),
    );
  await mount(load);
  const expiry = list.expiresAt;
  await act(async () => {
    await list.loadMore();
  });
  expect(getAnyScreenCache<PagedBooksCache>('paged:a')!.expiresAt).toBe(expiry);
  act(() => {
    void list.refresh();
    void list.loadMore();
  });
  expect(load).toHaveBeenCalledTimes(3);
  await act(async () => {
    refreshDone(page('refreshed'));
    await flush();
  });
  expect(list.books.map(book => book.id)).toEqual(['refreshed']);
});
