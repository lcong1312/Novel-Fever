import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Pressable, SafeAreaView, Text, View} from 'react-native';
import {getChapters} from '../services/api';
import {getAnyScreenCache, patchScreenCache} from '../services/screenCache';
import {getOfflineChapters, saveChapters} from '../services/storage';
import {useScreenReady} from '../services/useScreenReady';
import type {Chapter, Screen} from '../types';
import {ChapterList} from './ChapterList';
import {AppIcon, TopAction} from './common';
import {EmptyState, LoadingState} from './LoadingState';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';

type ContentsCache = {
  chapters: Chapter[];
  ascending: boolean;
  scrollIndex?: number;
};
export function ContentsScreen({
  bookId,
  setScreen,
  backScreen,
}: {
  bookId: string;
  setScreen: (screen: Screen) => void;
  backScreen?: Screen;
}) {
  const {goBack} = useNavigation();
  const cacheKey = `screen:contents:${bookId}`;
  const cached = getAnyScreenCache<ContentsCache>(cacheKey);
  const ready = useScreenReady(bookId);
  const [chapters, setChapters] = useState(cached?.chapters || []);
  const [loading, setLoading] = useState(!cached?.chapters.length);
  const [ascending, setAscending] = useState(cached?.ascending ?? true);
  const [initialIndex, setInitialIndex] = useState(cached?.scrollIndex || 0);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const currentChapterId =
    (backScreen?.name === 'reader' ||
      backScreen?.name === 'tts' ||
      backScreen?.name === 'ttsBg') &&
    backScreen.bookId === bookId
      ? backScreen.chapterId
      : undefined;
  useEffect(() => {
    if (!ready) {
      return;
    }
    let alive = true;
    setMessage('');
    async function load() {
      try {
        const offline = await getOfflineChapters(bookId);
        if (!alive) {
          return;
        }
        if (offline.length) {
          setChapters(offline);
          setLoading(false);
        }
        const value = await getChapters(bookId);
        if (!alive) {
          return;
        }
        setChapters(value);
        patchScreenCache<ContentsCache>(cacheKey, {chapters: value});
        void saveChapters(value).catch(error =>
          console.error('Error saving chapter catalog:', error),
        );
      } catch (error) {
        if (alive) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'Không tải được danh sách chương.',
          );
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [bookId, cacheKey, ready, attempt]);
  const sorted = useMemo(
    () => (ascending ? chapters : [...chapters].reverse()),
    [ascending, chapters],
  );
  const currentIndex = useMemo(
    () => sorted.findIndex(chapter => chapter.id === currentChapterId),
    [sorted, currentChapterId],
  );
  const select = useCallback(
    (chapter: Chapter) => {
      if (backScreen?.name === 'tts' || backScreen?.name === 'ttsBg') {
        setScreen({
          name: 'tts',
          bookId,
          chapterId: chapter.id,
          backScreen: {name: 'contents', bookId, backScreen},
        });
      } else {
        setScreen({
          name: 'reader',
          bookId,
          chapterId: chapter.id,
          backScreen: {name: 'detail', bookId},
        });
      }
    },
    [backScreen, bookId, setScreen],
  );
  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.contentTop}>
        <TopAction
          icon="back"
          onPress={() => goBack(backScreen || {name: 'detail', bookId})}
        />
        <Text style={styles.contentTitle}>Danh sách chương</Text>
        <View style={styles.topAction} />
      </View>
      <View style={styles.contentHead}>
        <Text style={styles.contentCount}>
          Tổng số: {chapters.length} chương
        </Text>
        <Pressable
          style={{flexDirection: 'row', alignItems: 'center', gap: 6}}
          accessibilityRole="button"
          onPress={() => {
            setAscending(value => !value);
            setInitialIndex(0);
            patchScreenCache<ContentsCache>(cacheKey, {
              ascending: !ascending,
              scrollIndex: 0,
            });
          }}>
          <AppIcon name="sort" size={18} />
          <Text style={styles.contentSortText}>
            {ascending ? 'Cũ nhất' : 'Mới nhất'}
          </Text>
        </Pressable>
      </View>
      {!ready || (loading && !chapters.length) ? (
        <LoadingState label="Đang tải danh sách chương..." />
      ) : !chapters.length && message ? (
        <EmptyState
          message={message}
          onRetry={() => {
            setLoading(true);
            setAttempt(value => value + 1);
          }}
        />
      ) : (
        <>
          {message ? (
            <Text style={styles.contentMessage}>
              Đang hiển thị danh sách đã lưu. {message}
            </Text>
          ) : null}
          <ChapterList
            key={`${ascending}:${currentChapterId || ''}:${currentIndex}`}
            chapters={sorted}
            currentChapterId={currentChapterId}
            scrollToCurrent={currentIndex >= 0}
            onSelect={select}
            initialIndex={initialIndex}
            onScrollIndex={index =>
              patchScreenCache<ContentsCache>(cacheKey, {scrollIndex: index})
            }
          />
        </>
      )}
    </SafeAreaView>
  );
}
