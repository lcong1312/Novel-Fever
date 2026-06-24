import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {getRankings, listBooks} from '../services/api';
import type {Book, Screen} from '../types';
import {BottomNav, compact, coverSource} from './common';
import {styles} from './styles';

const dartRankingTabs = [
  ['views', 'Xem nhiều'],
  ['votes', 'Đề cử'],
  ['likes', 'Yêu thích'],
] as const;

export function RankingScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [type, setType] =
    useState<(typeof dartRankingTabs)[number][0]>('views');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setPage(1);
    setHasNextPage(true);
    getRankings({gender: 1, kind: 1, type, limit: 20, page: 1})
      .then(res => {
        if (alive) {
          setBooks(res.books);
          setHasNextPage(!!res.pagination?.next);
        }
      })
      .catch(err => {
        console.error('Error loading ranking data:', err);
        if (alive) {
          listBooks().then(setBooks);
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [type]);

  const loadMore = () => {
    if (loading || loadingMore || !hasNextPage) {
      return;
    }
    setLoadingMore(true);
    const nextPage = page + 1;
    getRankings({gender: 1, kind: 1, type, limit: 20, page: nextPage})
      .then(res => {
        setBooks(prev => [...prev, ...res.books]);
        setPage(nextPage);
        setHasNextPage(!!res.pagination?.next);
      })
      .catch(err => {
        console.error('Error loading more ranking data:', err);
      })
      .finally(() => {
        setLoadingMore(false);
      });
  };

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView
        contentContainerStyle={styles.tabScreen}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={400}
        onScroll={event => {
          const {layoutMeasurement, contentOffset, contentSize} =
            event.nativeEvent;
          const isNearBottom =
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 100;
          if (isNearBottom) {
            loadMore();
          }
        }}>
        <View style={styles.filterRow}>
          <Pressable style={[styles.filterPill, styles.monthPill]}>
            <Text style={styles.filterText}>6/2026</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rankingTabs}>
            {dartRankingTabs.map(([id, label]) => (
              <Pressable key={id} onPress={() => setType(id)}>
                <Text
                  style={[styles.rankTab, type === id && styles.rankTabActive]}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        {loading && books.length === 0 ? (
          <ActivityIndicator
            style={styles.loading}
            color="#1b6f96"
            size="large"
          />
        ) : null}
        {books.map((book, index) => (
          <Pressable
            key={`${book.id}-${index}`}
            style={styles.rankingRow}
            onPress={() =>
              setScreen({
                name: 'detail',
                bookId: book.id,
                backScreen: {name: 'ranking'},
              })
            }>
            <Image source={coverSource(book)} style={styles.rankCover} />
            <View style={styles.rankingInfo}>
              <Text style={styles.genreText}>
                #{book.categories?.[0]?.toUpperCase() || 'HUYỀN HUYỄN'}
              </Text>
              <View style={styles.rankTitleLine}>
                <Text
                  style={[styles.rankMedal, index > 2 && styles.rankMedalBlue]}>
                  {index + 1}
                </Text>
                <Text style={styles.rankBookTitle} numberOfLines={2}>
                  {book.title}
                </Text>
              </View>
              <Text style={styles.rankAuthor} numberOfLines={1}>
                {book.author || 'Đang cập nhật'}
              </Text>
              <Text style={styles.rankStats}>
                ☆ {book.reviewScore || '4.9'} ▣{' '}
                {compact(book.viewCount || book.voteCount)}
              </Text>
            </View>
          </Pressable>
        ))}
        {loadingMore ? (
          <ActivityIndicator style={{marginVertical: 12}} />
        ) : null}
      </ScrollView>
      <BottomNav active="ranking" setScreen={setScreen} />
    </SafeAreaView>
  );
}
