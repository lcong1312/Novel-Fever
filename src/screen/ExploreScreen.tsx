import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {addBookmark, findBooks, getTopBoxes} from '../services/api';
import {
  getAuthToken,
  markLibrarySyncPending,
  removeLegacyDemoData,
  saveBook,
} from '../services/storage';
import {getAnyScreenCache, patchScreenCache} from '../services/screenCache';
import type {Book, Screen} from '../types';
import {
  AppIcon,
  BookCover,
  BottomNav,
  HorizontalCovers,
  SectionTitle,
  snippet,
  stars,
  TopAction,
} from './common';
import {styles} from './styles';
import {
  exploreSections,
  getExploreSnapshot,
  isExploreSectionFresh,
  loadExploreSnapshot,
  saveExploreSection,
  type ExploreSection,
} from '../services/exploreCache';

type ExploreCache = {
  selectedBookId?: string;
  savedBookmarkIds: Record<string, boolean>;
};

const EXPLORE_CACHE_KEY = 'screen:explore:ui:v2';

export function ExploreScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const exploreCache = getAnyScreenCache<ExploreCache>(EXPLORE_CACHE_KEY);
  const snapshot = getExploreSnapshot();
  const [books, setBooks] = useState<Book[]>(snapshot.books?.books || []);
  const [featured, setFeatured] = useState<Book[]>(
    snapshot.featured?.books || [],
  );
  const [suggested, setSuggested] = useState<Book[]>(
    snapshot.suggested?.books || [],
  );
  const [loading, setLoading] = useState<Record<ExploreSection, boolean>>({
    books: !snapshot.books,
    featured: !snapshot.featured,
    suggested: !snapshot.suggested,
  });
  const [errors, setErrors] = useState<Partial<Record<ExploreSection, string>>>(
    {},
  );
  const reloadSectionRef =
    useRef<(section: ExploreSection, force?: boolean) => void>();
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
    const pending = new Set<ExploreSection>();
    const timers: Partial<
      Record<ExploreSection, ReturnType<typeof setTimeout>>
    > = {};
    const apply = {
      books: setBooks,
      featured: setFeatured,
      suggested: setSuggested,
    };
    const request = {
      books: () => findBooks({limit: 20}).then(value => value.books),
      featured: () => getTopBoxes({kind: 1, limit: 9}),
      suggested: () =>
        findBooks({sort: '-vote_count', limit: 6}).then(value => value.books),
    };
    const loadSection = async (section: ExploreSection, force = false) => {
      if (!alive || pending.has(section)) return;
      const cached = getExploreSnapshot()[section];
      if (cached) apply[section](cached.books);
      if (!force && isExploreSectionFresh(section)) {
        setLoading(current => ({...current, [section]: false}));
        schedule(section);
        return;
      }
      if (timers[section]) clearTimeout(timers[section]);
      pending.add(section);
      let failed = false;
      setLoading(current => ({...current, [section]: true}));
      setErrors(current => ({...current, [section]: undefined}));
      try {
        const value = await request[section]();
        if (!alive) return;
        saveExploreSection(section, value);
        apply[section](getExploreSnapshot()[section]!.books);
      } catch (error) {
        failed = true;
        if (alive)
          setErrors(current => ({
            ...current,
            [section]:
              error instanceof Error ? error.message : 'Không tải được truyện.',
          }));
      } finally {
        pending.delete(section);
        if (alive) {
          setLoading(current => ({...current, [section]: false}));
          schedule(section, failed ? 30000 : undefined);
        }
      }
    };
    const schedule = (section: ExploreSection, retryMs?: number) => {
      if (timers[section]) clearTimeout(timers[section]);
      const delay =
        retryMs ??
        Math.max(
          1000,
          Math.min(
            30000,
            (getExploreSnapshot()[section]?.expiresAt || 0) - Date.now(),
          ),
        );
      timers[section] = setTimeout(() => {
        void loadSection(section);
      }, delay);
    };
    reloadSectionRef.current = (section, force) => {
      void loadSection(section, force);
    };
    removeLegacyDemoData().catch(err => {
      console.error('Error removing legacy demo data:', err);
    });
    void loadExploreSnapshot().then(() => {
      if (alive)
        exploreSections.forEach(section => {
          void loadSection(section);
        });
    });
    return () => {
      alive = false;
      Object.values(timers).forEach(timer => clearTimeout(timer));
      reloadSectionRef.current = undefined;
    };
  }, []);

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
    });
  }, [selectedBookId]);

  useEffect(() => {
    patchScreenCache<ExploreCache>(EXPLORE_CACHE_KEY, {
      savedBookmarkIds,
    });
  }, [savedBookmarkIds]);

  async function saveBookmark(book: Book) {
    if (savingBookmarkId || savedBookmarkIds[book.id]) {
      return;
    }
    setSavingBookmarkId(book.id);
    try {
      await saveBook({...book, isFavorite: true});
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
        });
        return next;
      });
    } catch (err) {
      console.error('Error saving bookmark:', err);
    } finally {
      setSavingBookmarkId(undefined);
    }
  }

  function sectionStatus(section: ExploreSection) {
    if (loading[section])
      return (
        <ActivityIndicator
          accessibilityLabel="Đang tải truyện"
          style={styles.loading}
        />
      );
    if (!errors[section]) return null;
    return (
      <View style={{paddingVertical: 12, gap: 8}}>
        <Text style={{color: '#64748b'}}>{errors[section]}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => reloadSectionRef.current?.(section, true)}>
          <Text style={{color: '#1b6f96'}}>Thử lại</Text>
        </Pressable>
      </View>
    );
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
              accessibilityLabel={book.title}
              onPress={() =>
                setScreen({
                  name: 'detail',
                  bookId: book.id,
                  backScreen: {name: 'explore'},
                })
              }>
              <BookCover
                book={book}
                variant="banner"
                style={styles.heroImageFill}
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

        {sectionStatus('featured')}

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
        {sectionStatus('books')}
        {selected ? (
          <View style={styles.featuredRow}>
            <View style={styles.featuredCopy}>
              <Text style={styles.genreText}>
                {(selected.categories?.[0] ||
                  (selected.source === 'Import Epub'
                    ? selected.source
                    : 'Huyền Huyễn')).toUpperCase()}
              </Text>
              <Text style={styles.listTitle} numberOfLines={1}>
                {selected.title}
              </Text>
              <Text style={styles.summary} numberOfLines={3}>
                {snippet(
                  selected.description || selected.descriptionPreview,
                  116,
                )}
              </Text>
              <Text style={styles.rating}>
                <Text style={styles.starText}>{stars}</Text>{' '}
                {selected.reviewScore || '—'}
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
                    <AppIcon
                      name={savedBookmarkIds[selected.id] ? 'check' : 'plus'}
                      color="#fff"
                      size={22}
                    />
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
              <BookCover book={selected} style={styles.largeCover} />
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
                <BookCover book={book} style={styles.recommendCover} />
                <Text style={styles.recommendText} numberOfLines={2}>
                  {book.title}
                </Text>
                <Text style={styles.recommendGenre} numberOfLines={1}>
                  {book.categories?.[0] ||
                    (book.source === 'Import Epub' ? book.source : 'Tiên Hiệp')}
                </Text>
              </Pressable>
            ))}
        </View>
        {sectionStatus('suggested')}
      </ScrollView>
      <BottomNav active="explore" setScreen={setScreen} />
    </SafeAreaView>
  );
}
