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
import type {Chapter, Screen} from '../types';
import {TopAction} from './common';
import {styles} from './styles';

export function ContentsScreen({
  bookId,
  setScreen,
}: {
  bookId: string;
  setScreen: (screen: Screen) => void;
}) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [ascending, setAscending] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setMessage('');
    getChapters(bookId)
      .then(value => {
        if (alive) {
          setChapters(value);
        }
      })
      .catch(err => {
        console.error('Error loading chapters:', err);
        if (alive) {
          setMessage(
            err instanceof Error
              ? err.message
              : 'Không tải được chương truyện.',
          );
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [bookId]);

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
          onPress={() => setScreen({name: 'detail', bookId})}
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
              setScreen({name: 'reader', bookId, chapterId: chapter.id})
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
