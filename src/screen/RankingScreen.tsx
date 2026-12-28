import React, {useCallback, useEffect, useState} from 'react';
import {
  FlatList,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {getRankings} from '../services/api';
import {usePagedBooks} from '../services/usePagedBooks';
import {ListRefreshFeedback, ListMoreFeedback} from './PagedListFeedback';
import {getAnyScreenCache, patchScreenCache} from '../services/screenCache';
import type {Screen} from '../types';
import {AppIcon, BookCover, BottomNav, compact} from './common';
import {styles} from './styles';
import {LoadingState, EmptyState} from './LoadingState';

const dartRankingTabs = [
  ['views', 'Xem nhiều'],
  ['votes', 'Đề cử'],
  ['likes', 'Yêu thích'],
] as const;

type RankingType = (typeof dartRankingTabs)[number][0];

type RankingStateCache = {
  type: RankingType;
};

export function RankingScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const stateCache = getAnyScreenCache<RankingStateCache>(
    'screen:ranking:state',
  );
  const [type, setType] = useState<RankingType>(stateCache?.type || 'views');
  const listCacheKey = `screen:ranking:v3:${type}`;
  const loadPage = useCallback(
    (page: number) => getRankings({gender: 1, kind: 1, type, limit: 20, page}),
    [type],
  );
  const list = usePagedBooks(listCacheKey, loadPage);
  useEffect(() => {
    patchScreenCache<RankingStateCache>('screen:ranking:state', {type});
  }, [type]);

  return (
    <SafeAreaView style={styles.app}>
      <FlatList
        showsVerticalScrollIndicator={false}
        style={{flex: 1}}
        contentContainerStyle={[styles.tabScreen, {flexGrow: 1}]}
        data={list.books}
        keyExtractor={book => book.id}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        onEndReached={() => {
          void list.loadMore();
        }}
        refreshing={list.refreshing}
        onRefresh={() => {
          void list.refresh();
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View>
            <ListRefreshFeedback
              refreshing={list.refreshing}
              error={list.error}
              hasBooks={list.books.length > 0}
              onRetry={() => {
                void list.refresh();
              }}
            />
            <View style={styles.filterRow}>
              <View style={styles.filterPill}>
                <Text style={styles.filterText}>Tất cả thời gian</Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rankingTabs}>
                {dartRankingTabs.map(([id, label]) => (
                  <Pressable key={id} onPress={() => setType(id)}>
                    <Text
                      style={[
                        styles.rankTab,
                        type === id && styles.rankTabActive,
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          list.loading ? (
            <LoadingState label="Đang tải bảng xếp hạng..." />
          ) : (
            <EmptyState
              message={list.error || 'Chưa có dữ liệu xếp hạng.'}
              onRetry={() => {
                void list.refresh();
              }}
            />
          )
        }
        ListFooterComponent={
          <ListMoreFeedback
            loading={list.loadingMore}
            error={list.moreError}
            onRetry={() => {
              void list.retryMore();
            }}
          />
        }
        renderItem={({item: book, index}) => (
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
            <BookCover book={book} style={styles.rankCover} />
            <View style={styles.rankingInfo}>
              <Text style={styles.genreText}>
                #{book.categories?.[0]?.toUpperCase() ||
                  (book.source === 'Import Epub' ? 'IMPORT EPUB' : 'HUYỀN HUYỄN')}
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
              <View
                style={{flexDirection: 'row', alignItems: 'center', gap: 5}}>
                <AppIcon name="star" size={14} color="#94a3b8" />
                <Text style={styles.rankStats}>
                  {compact(
                    type === 'views'
                      ? book.viewCount
                      : type === 'votes'
                      ? book.voteCount
                      : book.likeCount,
                  )}{' '}
                  {type === 'views'
                    ? 'lượt xem'
                    : type === 'votes'
                    ? 'đề cử'
                    : 'yêu thích'}
                </Text>
                <AppIcon name="book" size={14} color="#94a3b8" />
                <Text style={styles.rankStats}>
                  {compact(book.chapterCount)} chương
                </Text>
              </View>
            </View>
          </Pressable>
        )}
      />
      <BottomNav active="ranking" setScreen={setScreen} />
    </SafeAreaView>
  );
}
