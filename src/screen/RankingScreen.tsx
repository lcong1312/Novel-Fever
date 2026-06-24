import React, {useEffect, useState} from 'react';
import {Image, Pressable, SafeAreaView, ScrollView, Text, View} from 'react-native';
import {getRankings, listBooks} from '../services/api';
import type {Book, Screen} from '../types';
import {BottomNav, compact, coverSource} from './common';
import {styles} from './styles';

const dartRankingTabs = [
  ['views', 'Xem nhiều'],
  ['votes', 'Đề cử'],
  ['likes', 'Yêu thích'],
] as const;

export function RankingScreen({setScreen}: {setScreen: (screen: Screen) => void}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [type, setType] = useState<(typeof dartRankingTabs)[number][0]>('views');

  useEffect(() => {
    getRankings({gender: 1, kind: 1, type, limit: 30})
      .then(setBooks)
      .catch(() => listBooks().then(setBooks));
  }, [type]);

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView contentContainerStyle={styles.tabScreen}>
        <View style={styles.filterRow}>
          <Pressable style={styles.filterPill}>
            <Text style={styles.filterText}>Truyện Nam⌄</Text>
          </Pressable>
          <Pressable style={styles.filterPill}>
            <Text style={styles.filterText}>Chuyển ngữ⌄</Text>
          </Pressable>
          <Pressable style={[styles.filterPill, styles.monthPill]}>
            <Text style={styles.filterText}>6/2026</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rankingTabs}>
            {dartRankingTabs.map(([id, label]) => (
              <Pressable key={id} onPress={() => setType(id)}>
                <Text style={[styles.rankTab, type === id && styles.rankTabActive]}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        {books.map((book, index) => (
          <Pressable
            key={book.id}
            style={styles.rankingRow}
            onPress={() => setScreen({name: 'detail', bookId: book.id})}>
            <Image source={coverSource(book)} style={styles.rankCover} />
            <View style={styles.rankingInfo}>
              <Text style={styles.genreText}>
                #{book.categories?.[0]?.toUpperCase() || 'HUYỀN HUYỄN'}
              </Text>
              <View style={styles.rankTitleLine}>
                <Text style={[styles.rankMedal, index > 2 && styles.rankMedalBlue]}>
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
                ☆ {book.reviewScore || '4.9'}   ▣ {compact(book.viewCount || book.voteCount)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <BottomNav active="ranking" setScreen={setScreen} />
    </SafeAreaView>
  );
}
