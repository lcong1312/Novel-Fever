import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native';
import {findBooks, getTopBoxes, listBooks, searchBooks} from '../services/api';
import {seedDemo} from '../services/storage';
import type {Book, Screen} from '../types';
import {
  bannerSource,
  BottomNav,
  coverSource,
  HorizontalCovers,
  SectionTitle,
  snippet,
  stars,
  TopAction,
} from './common';
import {styles} from './styles';

export function ExploreScreen({setScreen}: {setScreen: (screen: Screen) => void}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [featured, setFeatured] = useState<Book[]>([]);
  const [suggested, setSuggested] = useState<Book[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const selected = books[0] || featured[0];

  useEffect(() => {
    let alive = true;
    seedDemo();
    Promise.allSettled([
      listBooks(),
      getTopBoxes({kind: 1, limit: 8}),
      findBooks({sort: '-vote_count', limit: 10}).then(value => value.books),
    ]).then(([bookResult, topResult, suggestResult]) => {
      if (!alive) {
        return;
      }
      if (bookResult.status === 'fulfilled') {
        setBooks(bookResult.value);
      }
      if (topResult.status === 'fulfilled') {
        setFeatured(topResult.value);
      }
      if (suggestResult.status === 'fulfilled') {
        setSuggested(suggestResult.value);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      return;
    }
    const timer = setTimeout(() => {
      searchBooks(query).then(setBooks).catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <ScrollView contentContainerStyle={styles.tabScreen}>
        <View style={styles.exploreTop}>
          <View style={styles.langCluster}>
            <View style={styles.roundBadge}>
              <Text style={styles.roundBadgeText}>♂</Text>
              <View style={styles.roundBadgeDot} />
            </View>
            <View style={styles.roundBadge}>
              <Text style={styles.roundBadgeText}>♦</Text>
              <View style={styles.roundBadgeDot} />
            </View>
            <Pressable style={styles.dropPill}>
              <Text style={styles.dropText}>Tất cả⌄</Text>
            </Pressable>
          </View>
          <View style={styles.topIcons}>
            <TopAction icon="search" />
            <TopAction icon="filter" onPress={() => setScreen({name: 'bookList'})} />
          </View>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm truyện"
          placeholderTextColor="#aaa"
          style={styles.hiddenSearch}
        />

        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.heroRail}>
          {(featured.length ? featured : books).slice(0, 5).map(book => (
            <Pressable
              key={book.id}
              onPress={() => setScreen({name: 'detail', bookId: book.id})}>
              <ImageBackground
                source={bannerSource(book)}
                style={styles.heroBanner}
                imageStyle={styles.heroImage}>
                <View style={styles.heroShade}>
                  <Text style={styles.heroTitle} numberOfLines={1}>
                    {book.title}
                  </Text>
                </View>
              </ImageBackground>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.dots}>
          {Array.from({length: 9}).map((_, index) => (
            <View
              key={index}
              style={[styles.dot, index === 0 && styles.dotActive]}
            />
          ))}
        </View>

        <SectionTitle title="Mới nhất" />
        <HorizontalCovers
          books={books}
          onOpen={book => setScreen({name: 'detail', bookId: book.id})}
        />
        {loading ? <ActivityIndicator style={styles.loading} /> : null}
        {selected ? (
          <View style={styles.featuredRow}>
            <View style={styles.featuredCopy}>
              <Text style={styles.genreText}>
                {(selected.categories?.[0] || 'Huyền Huyễn').toUpperCase()}
              </Text>
              <Text style={styles.listTitle} numberOfLines={1}>
                {selected.title}
              </Text>
              <Text style={styles.summary} numberOfLines={3}>
                {snippet(selected.description, 116)}
              </Text>
              <Text style={styles.rating}>
                <Text style={styles.starText}>{stars}</Text>  {selected.reviewScore || '4.9'}
              </Text>
              <View style={styles.inlineActions}>
                <Pressable
                  style={styles.readPill}
                  onPress={() =>
                    setScreen({name: 'detail', bookId: selected.id})
                  }>
                  <Text style={styles.readPillText}>Đọc</Text>
                </Pressable>
                <Pressable style={styles.plusRound}>
                  <Text style={styles.plusText}>＋</Text>
                </Pressable>
              </View>
            </View>
            <Image source={coverSource(selected)} style={styles.largeCover} />
          </View>
        ) : null}

        <SectionTitle title="Đề cử" />
        <View style={styles.recommendGrid}>
          {(suggested.length ? suggested : books).slice(0, 6).map(book => (
            <Pressable
              key={book.id}
              style={styles.recommendItem}
              onPress={() => setScreen({name: 'detail', bookId: book.id})}>
              <Image source={coverSource(book)} style={styles.recommendCover} />
              <Text style={styles.recommendText} numberOfLines={2}>
                {book.title}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <BottomNav active="explore" setScreen={setScreen} />
    </SafeAreaView>
  );
}
