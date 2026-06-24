import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {addBookmark, getBook, getChapters} from '../services/api';
import {
  getAuthToken,
  getOfflineBooks,
  getOfflineChapters,
  markLibrarySyncPending,
  saveBook,
} from '../services/storage';
import type {Book, Chapter, Screen} from '../types';
import {bannerSource, compact, coverSource, stars} from './common';
import {styles} from './styles';

export function DetailScreen({
  bookId,
  setScreen,
  backScreen,
}: {
  bookId: string;
  setScreen: (screen: Screen) => void;
  backScreen?: Screen;
}) {
  const [book, setBook] = useState<Book>();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [tab, setTab] = useState<'intro' | 'chapters'>('intro');
  const [sortAsc, setSortAsc] = useState(true);
  const [bookmarkState, setBookmarkState] = useState<
    'idle' | 'saving' | 'saved'
  >('idle');
  const firstChapter = chapters[0];

  const load = useCallback(async () => {
    const [bookValue, chapterValues] = await Promise.all([
      getBook(bookId).catch(async err => {
        console.error('Error loading book detail:', err);
        return (await getOfflineBooks()).find(item => item.id === bookId);
      }),
      getChapters(bookId).catch(err => {
        console.error('Error loading chapters:', err);
        return getOfflineChapters(bookId);
      }),
    ]);
    if (bookValue) {
      setBook(bookValue);
      setBookmarkState(
        bookValue.isFavorite || bookValue.following ? 'saved' : 'idle',
      );
    }
    setChapters(chapterValues);
  }, [bookId]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveBookmark() {
    if (!book || bookmarkState === 'saving' || bookmarkState === 'saved') {
      return;
    }
    setBookmarkState('saving');
    try {
      await saveBook({...book, isFavorite: true, following: false});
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

  const sorted = [...chapters].sort((a, b) =>
    sortAsc ? a.index - b.index : b.index - a.index,
  );

  return (
    <SafeAreaView style={styles.detailSafe}>
      <ScrollView
        contentContainerStyle={styles.detailScroll}
        showsVerticalScrollIndicator={false}>
        <ImageBackground
          source={bannerSource(book)}
          style={styles.detailHeader}
          blurRadius={12}>
          <View style={styles.detailOverlay} />
          <View style={styles.detailTopActions}>
            <Pressable
              style={styles.backCircle}
              onPress={() => setScreen(backScreen || {name: 'explore'})}>
              <View style={styles.vectorArrow}>
                <View style={styles.vectorArrowHead} />
                <View style={styles.vectorArrowStem} />
              </View>
            </Pressable>
          </View>
          <View style={styles.detailHero}>
            <Image source={coverSource(book)} style={styles.detailCover} />
            <View style={styles.detailHeroText}>
              <Text style={styles.kindBadge}>
                {book?.categories?.[0] || 'Tiên Hiệp'}
              </Text>
              <Text style={styles.detailTitle} numberOfLines={2}>
                {book?.title || 'Đang tải'}
              </Text>
              <Text style={styles.detailAuthor}>
                {book?.author || 'Đang cập nhật'}
              </Text>
              <Text style={styles.detailRating}>
                <Text style={styles.starText}>{stars}</Text>{' '}
                {book?.reviewScore || '4.9'} (
                {book?.ratingCount || book?.reviewCount || 33} đánh giá)
              </Text>
              <View style={styles.detailButtons}>
                <Pressable
                  disabled={!firstChapter}
                  style={styles.blueButton}
                  onPress={() =>
                    firstChapter &&
                    setScreen({
                      name: 'reader',
                      bookId,
                      chapterId: firstChapter.id,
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
                      {bookmarkState === 'saved' ? '✓ Đã thêm' : '＋ Thêm vào'}
                      {'\n'}
                      Tủ Truyện
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </ImageBackground>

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
              <Text style={styles.chapterCount}>
                Số chương ({chapters.length})
              </Text>
              <View style={styles.chapterHeadActions}>
                <Pressable
                  onPress={() => setScreen({name: 'contents', bookId})}>
                  <Text style={styles.sortIcon}>☰</Text>
                </Pressable>
                <Pressable onPress={() => setSortAsc(value => !value)}>
                  <Text style={styles.sortIcon}>≡</Text>
                </Pressable>
              </View>
            </View>
            {sorted.map(chapter => (
              <Pressable
                key={chapter.id}
                style={styles.chapterLine}
                onPress={() =>
                  setScreen({name: 'reader', bookId, chapterId: chapter.id})
                }>
                <Text style={styles.chapterLineText}>
                  {chapter.index} {chapter.title}
                  {chapter.createdAt
                    ? ` (${chapter.createdAt.slice(0, 16).replace('T', ' ')})`
                    : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {book ? (
        <View style={styles.miniPlayer}>
          <View>
            <Text style={styles.miniTitle} numberOfLines={1}>
              {book.title}
            </Text>
            <Text style={styles.miniSub}>
              {book.categories?.[0] || 'Tiên Hiệp'}
            </Text>
          </View>
          <Pressable
            disabled={!firstChapter}
            style={styles.miniRead}
            onPress={() =>
              firstChapter &&
              setScreen({name: 'reader', bookId, chapterId: firstChapter.id})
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
              <Text style={styles.plusText}>
                {bookmarkState === 'saved' ? '✓' : '＋'}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
