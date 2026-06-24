import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {getChapters} from '../services/api';
import {
  getAnyScreenCache,
  isScreenCacheFresh,
  patchScreenCache,
} from '../services/screenCache';
import {getOfflineChapters, saveChapters} from '../services/storage';
import type {Chapter, Screen} from '../types';
import {TopAction} from './common';
import {styles} from './styles';

type ContentsCache = {
  chapters: Chapter[];
  ascending: boolean;
  message: string;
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
  const cacheKey = `screen:contents:${bookId}`;
  const cached = getAnyScreenCache<ContentsCache>(cacheKey);
  const hasCached = Boolean(cached);
  const [chapters, setChapters] = useState<Chapter[]>(cached?.chapters || []);
  const [loading, setLoading] = useState(!cached);
  const [ascending, setAscending] = useState(cached?.ascending ?? true);
  const [message, setMessage] = useState(cached?.message || '');

  useEffect(() => {
    let alive = true;
    if (isScreenCacheFresh(cacheKey) && chapters.length > 0) {
      setLoading(false);
      return () => {
        alive = false;
      };
    }

    getOfflineChapters(bookId)
      .then(value => {
        if (!alive || value.length === 0) {
          return;
        }
        setChapters(value);
        setLoading(false);
        patchScreenCache<ContentsCache>(cacheKey, {
          chapters: value,
          message: '',
        });
      })
      .catch(err => {
        console.error('Error loading offline chapters:', err);
      });

    setLoading(!hasCached && chapters.length === 0);
    if (!chapters.length) {
      setMessage('');
    }
    getChapters(bookId)
      .then(value => {
        if (alive) {
          saveChapters(value).catch(err => {
            console.error('Error saving chapters offline:', err);
          });
          setChapters(value);
          patchScreenCache<ContentsCache>(cacheKey, {
            chapters: value,
            message: '',
          });
        }
      })
      .catch(err => {
        console.error('Error loading chapters:', err);
        if (alive) {
          getOfflineChapters(bookId)
            .then(value => {
              if (value.length > 0) {
                setChapters(value);
                setMessage('');
                patchScreenCache<ContentsCache>(cacheKey, {
                  chapters: value,
                  message: '',
                });
                return;
              }
              const nextMessage =
                err instanceof Error
                  ? err.message
                  : 'Không tải được chương truyện.';
              setMessage(nextMessage);
              patchScreenCache<ContentsCache>(cacheKey, {
                message: nextMessage,
              });
            })
            .catch(() => {
              const nextMessage =
                err instanceof Error
                  ? err.message
                  : 'Không tải được chương truyện.';
              setMessage(nextMessage);
              patchScreenCache<ContentsCache>(cacheKey, {
                message: nextMessage,
              });
            });
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [bookId, cacheKey, chapters.length, hasCached]);

  useEffect(() => {
    if (chapters.length === 0 && !message) {
      return;
    }
    patchScreenCache<ContentsCache>(cacheKey, {ascending});
  }, [ascending, cacheKey, chapters.length, message]);

  const sorted = useMemo(
    () =>
      [...chapters].sort((a, b) =>
        ascending ? a.index - b.index : b.index - a.index,
      ),
    [ascending, chapters],
  );

  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.contentTop}>
        <TopAction
          icon="close"
          onPress={() => setScreen(backScreen || {name: 'detail', bookId})}
        />
        <Text style={styles.contentTitle}>Danh sách chương</Text>
        <View style={styles.topAction} />
      </View>
      <View style={styles.contentHead}>
        <Text style={styles.contentCount}>
          Tổng số: {chapters.length} chương
        </Text>
        <Pressable
          style={styles.contentSort}
          onPress={() => setAscending(value => !value)}>
          <Text style={styles.contentSortText}>
            {ascending ? 'Cũ nhất ↑' : 'Mới nhất ↓'}
          </Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator style={styles.loading} /> : null}
      {message ? <Text style={styles.contentMessage}>{message}</Text> : null}
      {!loading && !message && sorted.length === 0 ? (
        <Text style={styles.contentMessage}>Không có chương truyện</Text>
      ) : null}
      <ScrollView
        contentContainerStyle={styles.contentList}
        showsVerticalScrollIndicator={false}>
        {sorted.map(chapter => (
          <Pressable
            key={chapter.id}
            style={styles.contentRow}
            onPress={() =>
              setScreen({
                name: 'reader',
                bookId,
                chapterId: chapter.id,
                backScreen: backScreen || {name: 'detail', bookId},
              })
            }>
            <View style={styles.contentRowText}>
              <Text style={styles.contentChapterTitle} numberOfLines={1}>
                {chapter.title}
              </Text>
              {chapter.createdAt ? (
                <Text style={styles.contentDate}>
                  {chapter.createdAt.slice(0, 16).replace('T', ' ')}
                </Text>
              ) : null}
            </View>
            <Text
              style={chapter.price ? styles.contentLocked : styles.contentOpen}>
              {chapter.price ? `${chapter.price} xu  🔒` : 'Mở'}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
