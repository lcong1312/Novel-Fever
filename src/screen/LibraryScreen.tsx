import React, {useEffect, useState} from 'react';
import {Image, Pressable, SafeAreaView, ScrollView, Text, View} from 'react-native';
import {getFavoriteBooks, getHistoryBooks, seedDemo} from '../services/storage';
import type {Book, Screen} from '../types';
import {BottomNav, coverSource, TopAction} from './common';
import {styles} from './styles';

export function LibraryScreen({setScreen}: {setScreen: (screen: Screen) => void}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [tab, setTab] = useState<'history' | 'bookmark'>('history');

  useEffect(() => {
    seedDemo().then(loadBooks);
  }, [tab]);

  function loadBooks() {
    const loader = tab === 'history' ? getHistoryBooks : getFavoriteBooks;
    loader().then(setBooks);
  }

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView contentContainerStyle={styles.tabScreen}>
        <View style={styles.pageTop}>
          <Text style={styles.mutedTitle}>Tủ Truyện</Text>
          <View style={styles.topIcons}>
            <TopAction icon="search" />
            <TopAction icon="settings" onPress={() => setScreen({name: 'settings'})} />
          </View>
        </View>
        <View style={styles.subTabs}>
          <Pressable onPress={() => setTab('history')}>
            <Text style={[styles.subTab, tab === 'history' && styles.subTabActive]}>
              Lịch sử
            </Text>
          </Pressable>
          <Pressable onPress={() => setTab('bookmark')}>
            <Text style={[styles.subTab, tab === 'bookmark' && styles.subTabActive]}>
              Đánh dấu
            </Text>
          </Pressable>
        </View>
        {books.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.folderIcon}>
              <View style={styles.folderTab} />
            </View>
            <Text style={styles.emptyText}>
              {tab === 'history'
                ? 'Tất cả những truyện bạn đọc sẽ nằm ở đây'
                : 'Những truyện đã đánh dấu sẽ nằm ở đây'}
            </Text>
            <Pressable onPress={() => setScreen({name: 'explore'})}>
              <Text style={styles.emptyText}>Bắt đầu khám phá</Text>
            </Pressable>
          </View>
        ) : (
          books.map(book => (
            <Pressable
              key={book.id}
              style={styles.libraryRow}
              onPress={() => setScreen({name: 'detail', bookId: book.id})}>
              <Image source={coverSource(book)} style={styles.libraryCover} />
              <View style={styles.libraryInfo}>
                <Text style={styles.listTitle}>{book.title}</Text>
                <Text style={styles.summary} numberOfLines={2}>
                  {book.description}
                </Text>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
      <BottomNav active="library" setScreen={setScreen} />
    </SafeAreaView>
  );
}
