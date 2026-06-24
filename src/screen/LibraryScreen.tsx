import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {
  addBookmark,
  getBookmarks,
  getReadingEntries,
  removeBookmark,
  syncReading,
} from '../services/api';
import {
  clearLocalLibraryData,
  clearLibrarySyncPending,
  getAuthToken,
  getAllProgress,
  getFavoriteBooks,
  getHistoryBooks,
  hasPendingLibrarySync,
  markLibrarySyncedForCurrentUser,
  removeFavoriteBook,
  removeLegacyDemoData,
  removeProgress,
  saveBooks,
  saveProgress,
} from '../services/storage';
import type {Book, ReadingProgress, Screen} from '../types';
import {BottomNav, coverSource} from './common';
import {styles} from './styles';

export function LibraryScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [tab, setTab] = useState<'history' | 'bookmark'>('history');
  const [progressByBook, setProgressByBook] = useState<
    Record<string, ReadingProgress>
  >({});
  const [loading, setLoading] = useState(false);
  const syncPromptOpenRef = useRef(false);

  async function syncRemoteLibraryToLocal(token: string) {
    const [remoteBookmarks, remoteReadings] = await Promise.all([
      getBookmarks(token).catch(err => {
        console.error('Error loading remote bookmarks:', err);
        return [];
      }),
      getReadingEntries(token).catch(err => {
        console.error('Error loading remote readings:', err);
        return [];
      }),
    ]);
    const readingBooks = remoteReadings.map(item => item.book);
    await saveBooks([...remoteBookmarks, ...readingBooks]);
    await Promise.all(
      remoteReadings
        .map(item => item.progress)
        .filter(Boolean)
        .map(progress => saveProgress(progress as ReadingProgress)),
    );
  }

  async function saveRemoteReadingEntries(
    entries: Awaited<ReturnType<typeof getReadingEntries>>,
  ) {
    await saveBooks(entries.map(item => item.book));
    await Promise.all(
      entries
        .map(item => item.progress)
        .filter(Boolean)
        .map(progress => saveProgress(progress as ReadingProgress)),
    );
  }

  async function uploadLocalLibraryToAccount(token: string) {
    const [localBookmarks, localProgress] = await Promise.all([
      getFavoriteBooks(),
      getAllProgress(),
    ]);
    await Promise.all([
      ...localBookmarks.map(book =>
        addBookmark(book.id, token).catch(err => {
          console.error('Error syncing local bookmark:', err);
          return undefined;
        }),
      ),
      ...localProgress.map(progress =>
        syncReading({
          bookId: progress.bookId,
          chapterId: progress.chapterId,
          scrollOffset: progress.scrollOffset,
          token,
        }).catch(err => {
          console.error('Error syncing local reading:', err);
          return undefined;
        }),
      ),
    ]);
  }

  const promptLibrarySync = useCallback(async (token: string) => {
    if (syncPromptOpenRef.current || !(await hasPendingLibrarySync())) {
      return;
    }
    syncPromptOpenRef.current = true;
    await new Promise<void>(resolve => {
      Alert.alert(
        'Đồng bộ tủ sách',
        'Bạn có muốn đồng bộ lại tủ sách không?',
        [
          {
            text: 'Hủy',
            style: 'cancel',
            onPress: async () => {
              await clearLocalLibraryData();
              await syncRemoteLibraryToLocal(token);
              await markLibrarySyncedForCurrentUser();
              resolve();
            },
          },
          {
            text: 'Đồng ý',
            onPress: async () => {
              await uploadLocalLibraryToAccount(token);
              await syncRemoteLibraryToLocal(token);
              await clearLibrarySyncPending();
              await markLibrarySyncedForCurrentUser();
              resolve();
            },
          },
        ],
        {cancelable: true, onDismiss: resolve},
      );
    });
    syncPromptOpenRef.current = false;
  }, []);

  const loadRemoteBooksForTab = useCallback(
    async (token: string) => {
      if (tab === 'history') {
        const entries = await getReadingEntries(token);
        await saveRemoteReadingEntries(entries);
        return entries.map(item => item.book);
      }
      const [remoteBooks, remoteReadings] = await Promise.all([
        getBookmarks(token),
        getReadingEntries(token),
      ]);
      await saveBooks(remoteBooks);
      await saveRemoteReadingEntries(remoteReadings);
      return remoteBooks;
    },
    [tab],
  );

  const loadBooks = useCallback(async () => {
    setLoading(true);
    const fallbackLoader =
      tab === 'history' ? getHistoryBooks : getFavoriteBooks;
    try {
      await removeLegacyDemoData();
      const token = (await getAuthToken()) || undefined;
      if (token) {
        await promptLibrarySync(token);
        const remoteBooks = await loadRemoteBooksForTab(token);
        setBooks(remoteBooks);
        return;
      }
      setBooks(await fallbackLoader());
    } catch (err) {
      console.error('Error loading library:', err);
      setBooks(await fallbackLoader());
    } finally {
      setLoading(false);
    }
  }, [loadRemoteBooksForTab, promptLibrarySync, tab]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  useEffect(() => {
    getAllProgress()
      .then(progress =>
        setProgressByBook(
          Object.fromEntries(progress.map(item => [item.bookId, item])),
        ),
      )
      .catch(err => {
        console.error('Error loading reading progress:', err);
      });
  }, [books]);

  async function removeBookmarkBook(book: Book) {
    setBooks(current => current.filter(item => item.id !== book.id));
    await removeFavoriteBook(book.id);
    const token = (await getAuthToken()) || undefined;
    if (token) {
      removeBookmark(book.id, token).catch(err => {
        console.error('Error removing bookmark:', err);
        return undefined;
      });
    }
  }

  async function removeHistoryBook(book: Book) {
    setBooks(current => current.filter(item => item.id !== book.id));
    setProgressByBook(current => {
      const next = {...current};
      delete next[book.id];
      return next;
    });
    await removeProgress(book.id);
  }

  function openBookOptions(book: Book) {
    const title = tab === 'history' ? 'Xóa khỏi Lịch sử' : 'Xóa khỏi Đánh dấu';
    const message =
      tab === 'history'
        ? `Xóa "${book.title}" khỏi lịch sử đọc?`
        : `Xóa "${book.title}" khỏi tủ truyện?`;
    Alert.alert(title, message, [
      {text: 'Hủy', style: 'cancel'},
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () =>
          tab === 'history'
            ? removeHistoryBook(book)
            : removeBookmarkBook(book),
      },
    ]);
  }

  function readingLabel(book: Book) {
    const progress = progressByBook[book.id];
    const current = progress?.chapterIndex ?? book.currentChapterIndex;
    const total = book.chapterCount || book.latestChapterIndex || undefined;

    if (current && total) {
      return `Đã đọc ${current}/${total}`;
    }
    if (current) {
      return `Đã đọc ${current}`;
    }
    return total ? `Đã đọc 1/${total}` : 'Đã đọc 1';
  }

  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.libraryScreen}>
        <View style={styles.libraryHeader}>
          <View style={styles.pageTop}>
            <Text style={styles.mutedTitle}>Tủ Truyện</Text>
          </View>
          <View style={styles.subTabs}>
            <Pressable onPress={() => setTab('history')}>
              <Text
                style={[
                  styles.subTab,
                  tab === 'history' && styles.subTabActive,
                ]}>
                Lịch sử
              </Text>
            </Pressable>
            <Pressable onPress={() => setTab('bookmark')}>
              <Text
                style={[
                  styles.subTab,
                  tab === 'bookmark' && styles.subTabActive,
                ]}>
                Đánh dấu
              </Text>
            </Pressable>
          </View>
        </View>
        <ScrollView
          style={styles.libraryListScroll}
          contentContainerStyle={styles.libraryListContent}
          showsVerticalScrollIndicator={false}>
          {loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator color="#aa6951" />
            </View>
          ) : books.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.folderIcon}>
                <View style={styles.folderTab} />
                <View style={styles.folderPaper} />
                <View style={styles.folderFront} />
              </View>
              <Text style={styles.emptyText}>
                {tab === 'history'
                  ? 'Tất cả những truyện bạn đọc sẽ nằm ở đây'
                  : 'Những truyện đã đánh dấu sẽ nằm ở đây'}
              </Text>
              <Pressable
                style={styles.emptyButton}
                onPress={() => setScreen({name: 'explore'})}>
                <Text style={styles.emptyButtonText}>Bắt đầu khám phá</Text>
              </Pressable>
            </View>
          ) : (
            books.map(book => (
              <Pressable
                key={book.id}
                style={styles.libraryRow}
                onLongPress={() => openBookOptions(book)}
                onPress={() => {
                  const progress = progressByBook[book.id];
                  const chapterId =
                    progress?.chapterId || book.currentChapterId;
                  if (tab === 'history' && chapterId) {
                    setScreen({
                      name: 'reader',
                      bookId: book.id,
                      chapterId,
                    });
                    return;
                  }
                  setScreen({name: 'detail', bookId: book.id});
                }}>
                <Image source={coverSource(book)} style={styles.libraryCover} />
                <View style={styles.libraryInfo}>
                  <Text style={styles.listTitle}>{book.title}</Text>
                  <Text style={styles.summary} numberOfLines={1}>
                    {readingLabel(book)}
                  </Text>
                </View>
                <Pressable
                  hitSlop={12}
                  style={styles.moreDotsButton}
                  onPress={() => openBookOptions(book)}>
                  <Text style={styles.moreDots}>⋮</Text>
                </Pressable>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
      <BottomNav active="library" setScreen={setScreen} />
    </SafeAreaView>
  );
}
