import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  Text,
  View,
} from 'react-native';
import {addBookmark, getBook, getChapters} from '../services/api';
import {getAnyScreenCache, patchScreenCache} from '../services/screenCache';
import {
  getAuthToken,
  getOfflineBooks,
  getOfflineChapters,
  getProgress,
  markLibrarySyncPending,
  saveBook,
} from '../services/storage';
import type {Book, Chapter, Screen} from '../types';
import {AppIcon, BookCover, compact, stars} from './common';
import {LoadingState} from './LoadingState';
import {useScreenReady} from '../services/useScreenReady';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';

type DetailCache = {
  book?: Book;
  chapters: Chapter[];
  tab: 'intro' | 'chapters';
  sortAsc: boolean;
  bookmarkState: 'idle' | 'saving' | 'saved';
  fetchedAt?: number;
  chaptersLoaded?: boolean;
};

export function DetailScreen({
  bookId,
  setScreen,
  backScreen,
  initialChapterId,
}: {
  bookId: string;
  setScreen: (screen: Screen) => void;
  backScreen?: Screen;
  initialChapterId?: string;
}) {
  const {goBack} = useNavigation();
  const cacheKey = `screen:detail:${bookId}`;
  const cached = getAnyScreenCache<DetailCache>(cacheKey);
  const [book, setBook] = useState<Book | undefined>(cached?.book);
  const [chapters, setChapters] = useState<Chapter[]>(cached?.chapters || []);
  const [tab, setTab] = useState<'intro' | 'chapters'>(cached?.tab || 'intro');
  const ready = useScreenReady(`${bookId}:${tab}`);
  const [loading, setLoading] = useState(!cached?.book);
  const [sortAsc, setSortAsc] = useState(cached?.sortAsc ?? true);
  const [bookmarkState, setBookmarkState] = useState<
    'idle' | 'saving' | 'saved'
  >(cached?.bookmarkState || 'idle');
  const [progressChapterId, setProgressChapterId] = useState<string>();
  const targetReadChapterId =
    initialChapterId || progressChapterId || book?.currentChapterId || chapters[0]?.id;
  const detailBackScreen: Screen = {
    name: 'detail',
    bookId,
    backScreen,
    initialChapterId,
  };

  const load = useCallback(
    async (isActive: () => boolean) => {
      const latest = getAnyScreenCache<DetailCache>(cacheKey);
      if (
        latest?.book &&
        latest.fetchedAt &&
        Date.now() - latest.fetchedAt < 30000
      ) {
        getProgress(bookId)
          .then(progress => {
            if (isActive()) setProgressChapterId(progress?.chapterId);
          })
          .catch(err => console.error('Error loading reading progress:', err));
        setLoading(false);
        if (!latest.chaptersLoaded) {
          try {
            const values = await getChapters(bookId);
            if (isActive()) {
              setChapters(values);
              patchScreenCache<DetailCache>(cacheKey, {
                chapters: values,
                chaptersLoaded: true,
              });
            }
          } catch (error) {
            console.error('Error loading chapters:', error);
          }
        }
        return;
      }

      const [offlineBook, offlineChapters, savedProgress] = await Promise.all([
        getOfflineBooks().then(items => items.find(item => item.id === bookId)),
        getOfflineChapters(bookId),
        getProgress(bookId),
      ]);
      if (!isActive()) return;
      setProgressChapterId(savedProgress?.chapterId);
      if (offlineBook) {
        setBook(offlineBook);
        setBookmarkState(
          offlineBook.isFavorite || offlineBook.following ? 'saved' : 'idle',
        );
      }
      if (offlineChapters.length > 0) {
        setChapters(offlineChapters);
      }
      if (offlineBook || offlineChapters.length > 0) {
        patchScreenCache<DetailCache>(cacheKey, {
          book: offlineBook,
          chapters: offlineChapters,
          bookmarkState:
            offlineBook?.isFavorite || offlineBook?.following
              ? 'saved'
              : 'idle',
        });
      }

      await Promise.all([
        getBook(bookId)
          .catch(async err => {
            console.error('Error loading book detail:', err);
            return undefined;
          })
          .then(bookValue => {
            if (!isActive()) return;
            if (bookValue) {
              const merged = {
                ...offlineBook,
                ...bookValue,
                isFavorite: bookValue.isFavorite ?? offlineBook?.isFavorite,
                following: bookValue.following ?? offlineBook?.following,
              };
              setBook(merged);
              const nextBookmarkState =
                merged.isFavorite || merged.following ? 'saved' : 'idle';
              setBookmarkState(nextBookmarkState);
              patchScreenCache<DetailCache>(cacheKey, {
                book: merged,
                bookmarkState: nextBookmarkState,
                fetchedAt: Date.now(),
              });
            }
            setLoading(false);
          }),
        getChapters(bookId)
          .catch(err => {
            console.error('Error loading chapters:', err);
            return offlineChapters;
          })
          .then(chapterValues => {
            if (!isActive()) return;
            setChapters(chapterValues);
            patchScreenCache<DetailCache>(cacheKey, {
              chapters: chapterValues,
              chaptersLoaded: true,
            });
          }),
      ]);
    },
    [bookId, cacheKey],
  );

  useEffect(() => {
    let alive = true;
    if (ready) {
      void load(() => alive).finally(() => {
        if (alive) setLoading(false);
      });
    }
    return () => {
      alive = false;
    };
  }, [load, ready]);

  useEffect(() => {
    if (!book && chapters.length === 0) {
      return;
    }
    patchScreenCache<DetailCache>(cacheKey, {
      book,
      chapters,
      tab,
      sortAsc,
      bookmarkState,
    });
  }, [book, bookmarkState, cacheKey, chapters, sortAsc, tab]);

  async function saveBookmark() {
    if (!book || bookmarkState === 'saving' || bookmarkState === 'saved') {
      return;
    }
    setBookmarkState('saving');
    try {
      await saveBook({...book, isFavorite: true});
      const token = (await getAuthToken()) || undefined;
      if (!token) {
        await markLibrarySyncPending();
        setBookmarkState('saved');
        return;
      }
      addBookmark(book.id, token).catch(err => {
        console.error('Error adding bookmark:', err);
        markLibrarySyncPending();
        return undefined;
      });
      setBookmarkState('saved');
    } catch (err) {
      console.error('Error saving bookmark:', err);
      setBookmarkState('idle');
    }
  }

  const sorted = useMemo(
    () => {
      if (tab !== 'chapters' || !ready) return [];
      return [...chapters].sort((a, b) =>
        sortAsc ? a.index - b.index : b.index - a.index,
      );
    },
    [chapters, ready, sortAsc, tab],
  );

  return (
    <SafeAreaView style={styles.detailSafe}>
      <FlatList
        showsVerticalScrollIndicator={false}
        style={{flex: 1}}
        contentContainerStyle={styles.detailScroll}
        data={sorted}
        keyExtractor={chapter => chapter.id}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={5}
        ListHeaderComponent={
          <View>
            <View style={styles.detailHeader}>
              <BookCover book={book} variant="backdrop" style={styles.detailBackdrop} />
              <View style={styles.detailOverlay} />
              <View style={styles.detailTopActions}>
                <Pressable
                  style={styles.backCircle}
                  onPress={() => goBack(backScreen || {name: 'explore'})}>
                  <View style={styles.vectorArrow}>
                    <View style={styles.vectorArrowHead} />
                    <View style={styles.vectorArrowStem} />
                  </View>
                </Pressable>
              </View>
              <View style={styles.detailHero}>
                <BookCover book={book} style={styles.detailCover} />
                <View style={styles.detailHeroText}>
                  <Text style={styles.kindBadge}>
                    {book?.source === 'Import Epub'
                      ? book.source
                      : book?.categories?.[0] || 'Tiên Hiệp'}
                  </Text>
                  <Text style={styles.detailTitle} numberOfLines={2}>
                    {book?.title || 'Đang tải'}
                  </Text>
                  <Text style={styles.detailAuthor} numberOfLines={1}>
                    {book?.author || 'Đang cập nhật'}
                  </Text>
                  <Text style={styles.detailRating}>
                    <Text style={styles.starText}>{stars}</Text>{' '}
                    {book?.reviewScore || '—'} (
                    {book?.ratingCount || book?.reviewCount || 0} đánh giá)
                  </Text>
                  <View style={styles.detailButtons}>
                    <Pressable
                      disabled={!targetReadChapterId}
                      style={styles.blueButton}
                      onPress={() =>
                        targetReadChapterId &&
                        setScreen({
                          name: 'reader',
                          bookId,
                          chapterId: targetReadChapterId,
                          backScreen: detailBackScreen,
                        })
                      }>
                      <Text style={styles.blueButtonText}>Đọc truyện</Text>
                    </Pressable>
                    <Pressable
                      style={styles.addLibraryButton}
                      disabled={bookmarkState !== 'idle'}
                      onPress={saveBookmark}>
                      {bookmarkState === 'saving' ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.addLibraryText}>
                          {bookmarkState === 'saved'
                            ? '✓ Đã thêm'
                            : '＋ Thêm vào'}
                          {'\n'}
                          Tủ Truyện
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>
            <View style={styles.detailTabs}>
              {[
                ['intro', 'Giới Thiệu'],
                ['chapters', 'D.S Chương'],
              ].map(([id, label]) => (
                <Pressable key={id} onPress={() => setTab(id as typeof tab)}>
                  <Text
                    style={[
                      styles.detailTab,
                      tab === id && styles.detailTabActive,
                    ]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {tab === 'intro' ? (
              <View>
                <View style={styles.statsBand}>
                  <View style={styles.statBlock}>
                    <Text style={styles.statNumber}>
                      {book?.chapterCount || chapters.length || 0}
                    </Text>
                    <Text style={styles.statLabel}>Chương - Còn tiếp</Text>
                  </View>
                  <View style={styles.statBlock}>
                    <Text style={styles.statNumber}>
                      {compact(book?.viewCount)}
                    </Text>
                    <Text style={styles.statLabel}>Lượt đọc</Text>
                  </View>
                </View>
                <Text style={styles.detailDescription}>
                  {book?.description || 'Chưa có mô tả.'}
                </Text>
              </View>
            ) : null}
            {/* Removed reviews and comments panels */}
            {tab === 'chapters' ? (
              <View style={styles.chapterPanel}>
                <View style={styles.chapterListHead}>
                  <View>
                    <Text style={styles.chapterCardTitle}>
                      Danh sách chương
                    </Text>
                    <Text style={styles.chapterCardCount}>
                      {chapters.length.toLocaleString('vi-VN')} chương
                    </Text>
                  </View>
                  <View style={styles.chapterHeadActions}>
                    <Pressable
                      style={styles.chapterActionButton}
                      accessibilityRole="button"
                      accessibilityLabel="Mở toàn bộ danh sách chương"
                      onPress={() =>
                        setScreen({
                          name: 'contents',
                          bookId,
                          backScreen: detailBackScreen,
                        })
                      }>
                      <AppIcon name="chapters" size={20} />
                    </Pressable>
                    <Pressable
                      style={styles.chapterActionButton}
                      accessibilityRole="button"
                      accessibilityLabel={
                        sortAsc
                          ? 'Sắp xếp chương mới nhất trước'
                          : 'Sắp xếp chương cũ nhất trước'
                      }
                      onPress={() => setSortAsc(value => !value)}>
                      <AppIcon name="sort" size={20} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          tab === 'chapters' ? (
            <View style={styles.chapterEmptyFrame}>
              {!ready ? (
                <LoadingState label="Đang mở danh sách chương..." />
              ) : (
                <Text style={styles.chapterCardCount}>
                  Chưa có chương truyện.
                </Text>
              )}
            </View>
          ) : null
        }
        renderItem={({item: chapter, index}) => (
          <Pressable
            key={chapter.id}
            style={[
              styles.chapterLine,
              chapter.id === targetReadChapterId && styles.chapterLineActive,
              index === sorted.length - 1 && styles.chapterLineLast,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Chương ${chapter.index}: ${chapter.title}`}
            accessibilityState={{selected: chapter.id === targetReadChapterId}}
            onPress={() =>
              setScreen({
                name: 'reader',
                bookId,
                chapterId: chapter.id,
                backScreen: detailBackScreen,
              })
            }>
            <View
              style={[
                styles.chapterNumberBadge,
                chapter.id === targetReadChapterId &&
                  styles.chapterNumberBadgeActive,
              ]}>
              <Text
                style={[
                  styles.chapterNumberText,
                  chapter.id === targetReadChapterId &&
                    styles.chapterNumberTextActive,
                ]}>
                {chapter.index}
              </Text>
            </View>
            <View style={styles.chapterLineContent}>
              <Text
                style={[
                  styles.chapterLineText,
                  chapter.id === targetReadChapterId &&
                    styles.chapterLineTextActive,
                ]}
                numberOfLines={2}>
                {chapter.title}
              </Text>
              <View style={styles.chapterMetadata}>
                {chapter.createdAt ? (
                  <Text style={styles.chapterDateText}>
                    {chapter.createdAt.slice(0, 16).replace('T', ' ')}
                  </Text>
                ) : null}
                {chapter.id === targetReadChapterId ? (
                  <Text style={styles.chapterReadingLabel}>Đang đọc</Text>
                ) : null}
              </View>
            </View>
            <AppIcon
              name="chevron"
              size={17}
              color={chapter.id === targetReadChapterId ? '#22739a' : '#b3becb'}
            />
          </Pressable>
        )}
      />
      {loading ? (
        <LoadingState overlay label="Đang tải thông tin truyện..." />
      ) : null}
      {book ? (
        <View style={styles.miniPlayer}>
          <View>
            <Text style={styles.miniTitle} numberOfLines={1}>
              {book.title}
            </Text>
            <Text style={styles.miniSub}>
              {book.source === 'Import Epub'
                ? book.source
                : book.categories?.[0] || 'Tiên Hiệp'}
            </Text>
          </View>
          <Pressable
            disabled={!targetReadChapterId}
            style={styles.miniRead}
            onPress={() =>
              targetReadChapterId &&
              setScreen({
                name: 'reader',
                bookId,
                chapterId: targetReadChapterId,
                backScreen: detailBackScreen,
              })
            }>
            <Text style={styles.miniReadText}>Đọc</Text>
          </Pressable>
          <Pressable
            style={styles.miniPlus}
            disabled={bookmarkState !== 'idle'}
            onPress={saveBookmark}>
            {bookmarkState === 'saving' ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <AppIcon
                name={bookmarkState === 'saved' ? 'check' : 'plus'}
                color="#fff"
                size={22}
              />
            )}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
