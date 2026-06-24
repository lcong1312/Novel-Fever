import React, {useCallback, useEffect, useState} from 'react';
import {
  Image,
  ImageBackground,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {API_CONFIG} from '../config';
import {
  getBook,
  getChapter,
  getChapters,
  getComments,
  getReviews,
  addBookmark,
  followBook,
  voteBook,
} from '../services/api';
import {
  getAuthToken,
  getOfflineBooks,
  getOfflineChapters,
  saveBook,
  saveChapter,
  toggleFavorite,
} from '../services/storage';
import type {Book, Chapter, Comment, Review, Screen} from '../types';
import {
  bannerSource,
  compact,
  coverSource,
  sleep,
  stars,
  TopAction,
} from './common';
import {styles} from './styles';

export function DetailScreen({
  bookId,
  setScreen,
}: {
  bookId: string;
  setScreen: (screen: Screen) => void;
}) {
  const [book, setBook] = useState<Book>();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [tab, setTab] = useState<'intro' | 'reviews' | 'comments' | 'chapters'>('intro');
  const [sortAsc, setSortAsc] = useState(true);
  const firstChapter = chapters[0];

  const load = useCallback(async () => {
    const [bookValue, chapterValues, commentValues, reviewValues] = await Promise.all([
      getBook(bookId).catch(async () => (await getOfflineBooks()).find(item => item.id === bookId)),
      getChapters(bookId).catch(() => getOfflineChapters(bookId)),
      getComments(bookId).catch(() => []),
      getReviews(bookId).catch(() => []),
    ]);
    if (bookValue) {
      setBook(bookValue);
    }
    setChapters(chapterValues);
    setComments(commentValues);
    setReviews(reviewValues);
  }, [bookId]);

  useEffect(() => {
    load();
  }, [load]);

  async function downloadChapters(list: Chapter[]) {
    if (!book) {
      return;
    }
    await saveBook(book);
    for (const chapter of list.slice(0, API_CONFIG.batchDownloadLimit)) {
      const full = await getChapter(bookId, chapter.id).catch(() => chapter);
      await saveChapter({...full, downloadedAt: new Date().toISOString()});
      await sleep(API_CONFIG.batchDelayMs);
    }
    load();
  }

  const sorted = [...chapters].sort((a, b) =>
    sortAsc ? a.index - b.index : b.index - a.index,
  );

  return (
    <SafeAreaView style={styles.detailSafe}>
      <ScrollView contentContainerStyle={styles.detailScroll}>
        <ImageBackground source={bannerSource(book)} style={styles.detailHeader} blurRadius={12}>
          <View style={styles.detailOverlay} />
          <View style={styles.detailTopActions}>
            <TopAction icon="back" onPress={() => setScreen({name: 'explore'})} />
          </View>
          <View style={styles.detailHero}>
            <Image source={coverSource(book)} style={styles.detailCover} />
            <View style={styles.detailHeroText}>
              <Text style={styles.kindBadge}>{book?.categories?.[0] || 'Tiên Hiệp'}</Text>
              <Text style={styles.detailTitle} numberOfLines={2}>
                {book?.title || 'Đang tải'}
              </Text>
              <Text style={styles.detailAuthor}>{book?.author || 'Đang cập nhật'}</Text>
              <Text style={styles.detailRating}>
                <Text style={styles.starText}>{stars}</Text> {book?.reviewScore || '4.9'} ({book?.ratingCount || book?.reviewCount || 33} đánh giá)
              </Text>
              <View style={styles.detailButtons}>
                <Pressable
                  disabled={!firstChapter}
                  style={styles.blueButton}
                  onPress={() =>
                    firstChapter &&
                    setScreen({name: 'reader', bookId, chapterId: firstChapter.id})
                  }>
                  <Text style={styles.blueButtonText}>Đọc truyện</Text>
                </Pressable>
                <Pressable
                  style={styles.addLibraryButton}
                  onPress={async () => {
                    if (!book) {
                      return;
                    }
                    await saveBook({...book, isFavorite: true});
                    const token = (await getAuthToken()) || undefined;
                    addBookmark(book.id, token).catch(() => undefined);
                    followBook(book.id, token).catch(() => undefined);
                  }}>
                  <Text style={styles.addLibraryText}>＋ Thêm vào{'\n'}Tủ Truyện</Text>
                </Pressable>
              </View>
              <View style={styles.detailQuickActions}>
                <Pressable onPress={() => setScreen({name: 'gifts', bookId})}>
                  <Text style={styles.detailQuickText}>Quà</Text>
                </Pressable>
                <Pressable onPress={() => setScreen({name: 'fans', bookId})}>
                  <Text style={styles.detailQuickText}>Fan</Text>
                </Pressable>
                <Pressable onPress={() => setScreen({name: 'addReview', bookId})}>
                  <Text style={styles.detailQuickText}>Review</Text>
                </Pressable>
                <Pressable onPress={() => setScreen({name: 'suggest', bookId})}>
                  <Text style={styles.detailQuickText}>Gợi ý</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const token = (await getAuthToken()) || undefined;
                    voteBook(bookId, token).catch(() => undefined);
                  }}>
                  <Text style={styles.detailQuickText}>Vote</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ImageBackground>

        <View style={styles.detailTabs}>
          {[
            ['intro', 'Giới Thiệu'],
            ['reviews', 'Đánh Giá'],
            ['comments', 'Bình Luận'],
            ['chapters', 'D.S Chương'],
          ].map(([id, label]) => (
            <Pressable key={id} onPress={() => setTab(id as typeof tab)}>
              <Text style={[styles.detailTab, tab === id && styles.detailTabActive]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === 'intro' ? (
          <View>
            <View style={styles.statsBand}>
              <View style={styles.statBlock}>
                <Text style={styles.statNumber}>{book?.chapterCount || chapters.length || 0}</Text>
                <Text style={styles.statLabel}>Chương - Còn tiếp</Text>
              </View>
              <View style={styles.statBlock}>
                <Text style={styles.statNumber}>{compact(book?.viewCount)}</Text>
                <Text style={styles.statLabel}>Lượt đọc</Text>
              </View>
            </View>
            <Text style={styles.detailDescription}>
              {book?.description || 'Chưa có mô tả.'}
            </Text>
          </View>
        ) : null}

        {tab === 'reviews' ? (
          <View style={styles.detailPanel}>
            <Pressable
              style={styles.featureButton}
              onPress={() => setScreen({name: 'addReview', bookId})}>
              <Text style={styles.featureButtonText}>Viết đánh giá</Text>
            </Pressable>
            {reviews.length ? (
              reviews.map(review => (
                <Text key={review.id} style={styles.panelLine}>
                  {review.userName || 'Reader'}: {review.body || 'Đánh giá truyện'}
                </Text>
              ))
            ) : (
              <Text style={styles.panelLine}>Chưa có đánh giá</Text>
            )}
          </View>
        ) : null}

        {tab === 'comments' ? (
          <View style={styles.detailPanel}>
            <Pressable
              style={styles.featureButton}
              onPress={() => setScreen({name: 'comments', bookId})}>
              <Text style={styles.featureButtonText}>Mở bình luận</Text>
            </Pressable>
            {comments.length ? (
              comments.map(comment => (
                <Text key={comment.id} style={styles.panelLine}>
                  {comment.userName || 'Reader'}: {comment.body}
                </Text>
              ))
            ) : (
              <Text style={styles.panelLine}>Chưa có bình luận</Text>
            )}
          </View>
        ) : null}

        {tab === 'chapters' ? (
          <View style={styles.chapterPanel}>
            <View style={styles.chapterListHead}>
              <Text style={styles.chapterCount}>Số chương ({chapters.length})</Text>
              <View style={styles.chapterHeadActions}>
                <Pressable onPress={() => setScreen({name: 'contents', bookId})}>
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
                onPress={() => setScreen({name: 'reader', bookId, chapterId: chapter.id})}>
                <Text style={styles.chapterLineText}>
                  {chapter.index}   {chapter.title}
                  {chapter.createdAt ? ` (${chapter.createdAt.slice(0, 16).replace('T', ' ')})` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {book ? (
        <View style={styles.miniPlayer}>
          <View>
            <Text style={styles.miniTitle} numberOfLines={1}>{book.title}</Text>
            <Text style={styles.miniSub}>{book.categories?.[0] || 'Tiên Hiệp'}</Text>
          </View>
          <Pressable
            disabled={!firstChapter}
            style={styles.miniRead}
            onPress={() =>
              firstChapter && setScreen({name: 'reader', bookId, chapterId: firstChapter.id})
            }>
            <Text style={styles.miniReadText}>Đọc</Text>
          </Pressable>
          <Pressable style={styles.miniPlus} onPress={() => downloadChapters(sorted)}>
            <Text style={styles.plusText}>＋</Text>
          </Pressable>
          <Pressable
            style={styles.miniPlus}
            onPress={() => book && toggleFavorite(book)}>
            <Text style={styles.plusText}>★</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
