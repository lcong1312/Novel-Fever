import React, {useEffect, useMemo, useRef, useState} from 'react';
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
  useWindowDimensions,
  View,
} from 'react-native';
import {
  addBookmark,
  findBooks,
  getTopBoxes,
  listBooks,
  searchBooks,
} from '../services/api';
import {
  getAuthToken,
  markLibrarySyncPending,
  removeLegacyDemoData,
  saveBook,
} from '../services/storage';
import {
  getAnyScreenCache,
  isScreenCacheFresh,
  patchScreenCache,
} from '../services/screenCache';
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

type ExploreCache = {
  books: Book[];
  featured: Book[];
  suggested: Book[];
  selectedBookId?: string;
  savedBookmarkIds: Record<string, boolean>;
  updatedAt: number;
};

const EXPLORE_CACHE_KEY = 'screen:explore';

export function ExploreScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const exploreCache = getAnyScreenCache<ExploreCache>(EXPLORE_CACHE_KEY);
  const [books, setBooks] = useState<Book[]>(exploreCache?.books || []);
  const [featured, setFeatured] = useState<Book[]>(
    exploreCache?.featured || [],
  );
  const [suggested, setSuggested] = useState<Book[]>(
    exploreCache?.suggested || [],
  );
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(
    !(exploreCache?.books?.length || exploreCache?.featured?.length),
  );
  const [heroIndex, setHeroIndex] = useState(0);
  const [selectedBookId, setSelectedBookId] = useState<string | undefined>(
    exploreCache?.selectedBookId,
  );
  const [savingBookmarkId, setSavingBookmarkId] = useState<string>();
  const [savedBookmarkIds, setSavedBookmarkIds] = useState<
    Record<string, boolean>
  >(exploreCache?.savedBookmarkIds || {});
  const heroRef = useRef<ScrollView>(null);
  const {width} = useWindowDimensions();
  const heroWidth = width - 32;
  const heroBooks = useMemo(
    () => (featured.length ? featured : books).slice(0, 9),
    [books, featured],
  );
  const selected =
    books.find(book => book.id === selectedBookId) || books[0] || featured[0];

  useEffect(() => {
    let alive = true;
    const latestCache = getAnyScreenCache<ExploreCache>(EXPLORE_CACHE_KEY);
    const hasFreshCache =
      isScreenCacheFresh(EXPLORE_CACHE_KEY) &&
      Boolean(latestCache?.books?.length || latestCache?.featured?.length);

    removeLegacyDemoData().catch(err => {
      console.error('Error removing legacy demo data:', err);
    });
    if (hasFreshCache) {
      setLoading(false);
      return () => {
        alive = false;
      };
    }
    setLoading(!(latestCache?.books?.length || latestCache?.featured?.length));
    Promise.allSettled([
      listBooks(),
      getTopBoxes({kind: 1, limit: 10}),
      findBooks({sort: '-vote_count', limit: 10}).then(value => value.books),
    ]).then(([bookResult, topResult, suggestResult]) => {
      if (!alive) {
        return;
      }
      let nextBooks = books;
      let nextFeatured = featured;
      let nextSuggested = suggested;
      if (bookResult.status === 'fulfilled') {
        nextBooks = bookResult.value;
        setBooks(nextBooks);
      } else {
        console.error('Error loading explore data:', bookResult.reason);
      }
      if (topResult.status === 'fulfilled') {
        nextFeatured = topResult.value;
        setFeatured(nextFeatured);
      } else {
        console.error('Error loading explore data:', topResult.reason);
      }
      if (suggestResult.status === 'fulfilled') {
        nextSuggested = suggestResult.value;
        setSuggested(nextSuggested);
      } else {
        console.error('Error loading explore data:', suggestResult.reason);
      }
      patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
        books: nextBooks,
        featured: nextFeatured,
        suggested: nextSuggested,
        updatedAt: Date.now(),
      });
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
      searchBooks(query)
        .then(result => {
          setBooks(result);
          patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
            books: result,
            updatedAt: Date.now(),
          });
        })
        .catch(err => console.error('Error loading explore data:', err));
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (heroBooks.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      setHeroIndex(current => {
        const next = (current + 1) % heroBooks.length;
        heroRef.current?.scrollTo({x: next * heroWidth, animated: true});
        return next;
      });
    }, 3500);
    return () => clearInterval(timer);
  }, [heroBooks.length, heroWidth]);

  useEffect(() => {
    patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
      selectedBookId,
      updatedAt: Date.now(),
    });
  }, [selectedBookId]);

  useEffect(() => {
    patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
      savedBookmarkIds,
      updatedAt: Date.now(),
    });
  }, [savedBookmarkIds]);

  async function saveBookmark(book: Book) {
    if (savingBookmarkId || savedBookmarkIds[book.id]) {
      return;
    }
    setSavingBookmarkId(book.id);
    try {
      await saveBook({...book, isFavorite: true, following: false});
      const token = (await getAuthToken()) || undefined;
      if (!token) {
        await markLibrarySyncPending();
      } else {
        addBookmark(book.id, token).catch(err => {
          console.error('Error adding bookmark:', err);
          markLibrarySyncPending();
          return undefined;
        });
      }
      setSavedBookmarkIds(current => {
        const next = {...current, [book.id]: true};
        patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
          savedBookmarkIds: next,
          updatedAt: Date.now(),
        });
        return next;
      });
    } catch (err) {
      console.error('Error saving bookmark:', err);
    } finally {
      setSavingBookmarkId(undefined);
    }
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <ScrollView
        contentContainerStyle={styles.tabScreen}
        showsVerticalScrollIndicator={false}>
        <View style={styles.exploreTop}>
          <View style={styles.topIcons}>
            <TopAction
              icon="search"
              onPress={() => setScreen({name: 'search'})}
            />
            <TopAction
              icon="filter"
              onPress={() => setScreen({name: 'bookList'})}
            />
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
          ref={heroRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={heroWidth}
          snapToAlignment="start"
          scrollEventThrottle={16}
          onMomentumScrollEnd={event => {
            const next = Math.round(
              event.nativeEvent.contentOffset.x / heroWidth,
            );
            setHeroIndex(Math.max(0, Math.min(next, heroBooks.length - 1)));
          }}
          style={styles.heroRail}>
          {heroBooks.map((book, index) => (
            <Pressable
              key={`${book.id}-${index}`}
              style={[styles.heroBanner, {width: heroWidth}]}
              onPress={() =>
                setScreen({
                  name: 'detail',
                  bookId: book.id,
                  backScreen: {name: 'explore'},
                })
              }>
              <ImageBackground
                source={bannerSource(book)}
                style={styles.heroImageFill}
                imageStyle={styles.heroImage}
              />
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.dots}>
          {heroBooks.map((_, index) => (
            <View
              key={index}
              style={[styles.dot, index === heroIndex && styles.dotActive]}
            />
          ))}
        </View>

        <SectionTitle
          title="Mới nhất"
          onPress={() =>
            setScreen({
              name: 'bookList',
              sort: '-new_chap_at',
              title: 'Mới nhất',
            })
          }
        />
        <HorizontalCovers
          books={books}
          selectedBookId={selected?.id}
          onOpen={book => setSelectedBookId(book.id)}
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
                <Text style={styles.starText}>{stars}</Text>{' '}
                {selected.reviewScore || '4.9'}
              </Text>
              <View style={styles.inlineActions}>
                <Pressable
                  style={styles.readPill}
                  onPress={() =>
                    setScreen({
                      name: 'detail',
                      bookId: selected.id,
                      backScreen: {name: 'explore'},
                    })
                  }>
                  <Text style={styles.readPillText}>Đọc</Text>
                </Pressable>
                <Pressable
                  style={styles.plusRound}
                  disabled={savingBookmarkId === selected.id}
                  onPress={() => saveBookmark(selected)}>
                  {savingBookmarkId === selected.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.plusText}>
                      {savedBookmarkIds[selected.id] ? '✓' : '＋'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
            <Pressable
              onPress={() =>
                setScreen({
                  name: 'detail',
                  bookId: selected.id,
                  backScreen: {name: 'explore'},
                })
              }>
              <Image source={coverSource(selected)} style={styles.largeCover} />
            </Pressable>
          </View>
        ) : null}

        <SectionTitle
          title="Đề cử"
          onPress={() =>
            setScreen({
              name: 'bookList',
              sort: '-vote_count',
              title: 'Đề cử',
            })
          }
        />
        <View style={styles.recommendGrid}>
          {(suggested.length ? suggested : books)
            .slice(0, 6)
            .map((book, index) => (
              <Pressable
                key={`${book.id}-${index}`}
                style={styles.recommendItem}
                onPress={() =>
                  setScreen({
                    name: 'detail',
                    bookId: book.id,
                    backScreen: {name: 'explore'},
                  })
                }>
                <Image
                  source={coverSource(book)}
                  style={styles.recommendCover}
                />
                <Text style={styles.recommendText} numberOfLines={2}>
                  {book.title}
                </Text>
                <Text style={styles.recommendGenre} numberOfLines={1}>
                  {book.categories?.[0] || 'Tiên Hiệp'}
                </Text>
              </Pressable>
            ))}
        </View>
      </ScrollView>
      <BottomNav active="explore" setScreen={setScreen} />
    </SafeAreaView>
  );
}
