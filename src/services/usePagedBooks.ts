import {useCallback, useEffect, useRef, useState} from 'react';
import type {Book} from '../types';
import {catalogExpiresAt} from './catalogFreshness';
import {getAnyScreenCache, setScreenCache} from './screenCache';

export type BookPage = {books: Book[]; pagination?: {next?: number | null}};
export type PagedBooksCache = {
  books: Book[];
  page: number;
  hasNextPage: boolean;
  expiresAt: number;
};
type ListState = PagedBooksCache & {
  key: string;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string;
  moreError: string;
};
const uniqueBooks = (books: Book[]) => [
  ...new Map(books.map(book => [book.id, book])).values(),
];
function initialState(key: string): ListState {
  const cache = getAnyScreenCache<PagedBooksCache>(key);
  return {
    key,
    books: cache?.books || [],
    page: cache?.page || 1,
    hasNextPage: cache?.hasNextPage || false,
    expiresAt: cache?.expiresAt || 0,
    loading: !cache,
    refreshing: false,
    loadingMore: false,
    error: '',
    moreError: '',
  };
}
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'Không tải được truyện. Hãy thử lại.';

export function usePagedBooks(
  cacheKey: string,
  loadPage: (page: number) => Promise<BookPage>,
) {
  const [state, setState] = useState(() => initialState(cacheKey));
  const epoch = useRef(0);
  const keyRef = useRef(cacheKey);
  const mounted = useRef(false);
  const moreLock = useRef<number>();
  const firstLock = useRef<number>();
  if (keyRef.current !== cacheKey) {
    keyRef.current = cacheKey;
    epoch.current += 1; // Reject old responses even before the next effect runs.
  }
  const current = state.key === cacheKey ? state : initialState(cacheKey);
  const currentRef = useRef(current);
  currentRef.current = current;
  const isCurrent = useCallback(
    (token: number) =>
      mounted.current && token === epoch.current && keyRef.current === cacheKey,
    [cacheKey],
  );

  const loadFirst = useCallback(
    async (token: number) => {
      firstLock.current = token;
      const previous = initialState(cacheKey);
      setState({
        ...previous,
        loading: previous.books.length === 0,
        refreshing: previous.books.length > 0,
      });
      try {
        const result = await loadPage(1);
        if (!isCurrent(token)) return;
        const value: PagedBooksCache = {
          books: uniqueBooks(result.books),
          page: 1,
          hasNextPage: Boolean(result.pagination?.next),
          expiresAt: catalogExpiresAt(result.books),
        };
        setScreenCache(cacheKey, value);
        setState({...initialState(cacheKey), ...value, loading: false});
      } catch (error) {
        if (isCurrent(token))
          setState(previousState => ({
            ...previousState,
            loading: false,
            refreshing: false,
            error: errorMessage(error),
          }));
      } finally {
        if (isCurrent(token) && firstLock.current === token)
          firstLock.current = undefined;
      }
    },
    [cacheKey, isCurrent, loadPage],
  );

  useEffect(() => {
    mounted.current = true;
    moreLock.current = undefined;
    firstLock.current = undefined;
    const token = ++epoch.current;
    const cached = initialState(cacheKey);
    setState(cached);
    if (cached.expiresAt <= Date.now()) void loadFirst(token);
    return () => {
      mounted.current = false;
      epoch.current += 1;
      moreLock.current = undefined;
      firstLock.current = undefined;
    };
  }, [cacheKey, loadFirst]);

  const refresh = useCallback(async () => {
    if (!mounted.current || firstLock.current !== undefined) return;
    moreLock.current = undefined;
    await loadFirst(++epoch.current);
  }, [loadFirst]);

  const loadMore = useCallback(
    async (retry = false) => {
      const previous = currentRef.current;
      if (
        !mounted.current ||
        firstLock.current !== undefined ||
        previous.loading ||
        previous.refreshing ||
        previous.error ||
        previous.loadingMore ||
        !previous.hasNextPage ||
        moreLock.current !== undefined ||
        (previous.moreError && !retry)
      )
        return;
      const token = epoch.current;
      moreLock.current = token; // React state alone cannot lock repeated onEndReached events.
      setState(value => ({...value, loadingMore: true, moreError: ''}));
      try {
        const result = await loadPage(previous.page + 1);
        if (!isCurrent(token)) return;
        const value: PagedBooksCache = {
          books: uniqueBooks([...previous.books, ...result.books]),
          page: previous.page + 1,
          hasNextPage: Boolean(result.pagination?.next),
          expiresAt: Math.min(
            previous.expiresAt,
            catalogExpiresAt(result.books),
          ),
        };
        setScreenCache(cacheKey, value);
        setState({...initialState(cacheKey), ...value, loading: false});
      } catch (error) {
        if (isCurrent(token))
          setState(value => ({
            ...value,
            loadingMore: false,
            moreError: errorMessage(error),
          }));
      } finally {
        if (isCurrent(token) && moreLock.current === token)
          moreLock.current = undefined;
      }
    },
    [cacheKey, isCurrent, loadPage],
  );

  return {...current, refresh, loadMore, retryMore: () => loadMore(true)};
}
