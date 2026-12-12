import React, {useEffect, useState} from 'react';
import {
  FlatList,
  Image,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {searchBooks} from '../services/api';
import {catalogExpiresAt} from '../services/catalogFreshness';
import {getAnyScreenCache, patchScreenCache} from '../services/screenCache';
import type {Book, Screen} from '../types';
import {AppIcon, coverSource, TopAction} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';
import {LoadingState, EmptyState} from './LoadingState';

type SearchCache = {
  expiresAt?: number;
  query: string;
  books: Book[];
};

export function SearchScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const cacheKey = 'screen:search';
  const {goBack} = useNavigation();
  const cached = getAnyScreenCache<SearchCache>(cacheKey);
  const [query, setQuery] = useState(cached?.query || '');
  const [books, setBooks] = useState<Book[]>(cached?.books || []);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    setMessage('');
    if (!query.trim()) {
      setLoading(false);
      setBooks([]);
      patchScreenCache<SearchCache>(cacheKey, {query, books: []});
      return;
    }
    const latestCache = getAnyScreenCache<SearchCache>(cacheKey);
    if (
      latestCache?.query === query &&
      Date.now() < (latestCache.expiresAt || 0)
    ) {
      setBooks(latestCache.books);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      searchBooks(query)
        .then(value => {
          if (!alive) {
            return;
          }
          setBooks(value);
          patchScreenCache<SearchCache>(cacheKey, {
            query,
            books: value,
            expiresAt: catalogExpiresAt(value),
          });
        })
        .catch(err => {
          if (alive) {
            setBooks([]);
            setMessage(
              err instanceof Error
                ? err.message
                : 'Không thể tìm truyện. Hãy thử lại.',
            );
          }
        })
        .finally(() => alive && setLoading(false));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <SafeAreaView style={styles.app}>
      {/* Search Header Bar */}
      <View
        style={{
          height: 56,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderBottomColor: '#f1f5f9',
          backgroundColor: '#fff',
          gap: 12,
        }}>
        <TopAction
          icon="back"
          color="#1e293b"
          onPress={() => goBack({name: 'explore'})}
        />

        <View
          style={{
            flex: 1,
            height: 38,
            borderRadius: 19,
            backgroundColor: '#f1f5f9',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
          }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm"
            placeholderTextColor="#94a3b8"
            autoFocus={true}
            style={{
              flex: 1,
              fontSize: 14,
              color: '#1e293b',
              padding: 0,
            }}
          />
          <AppIcon name="search" size={18} active={true} />
        </View>

        <Pressable
          onPress={() => setScreen({name: 'bookList'})}
          style={{
            width: 32,
            height: 32,
            justifyContent: 'center',
            alignItems: 'center',
          }}>
          <AppIcon name="filter" size={20} active={true} />
        </Pressable>
      </View>

      {/* Results / List */}
      <FlatList
        showsVerticalScrollIndicator={false}
        style={{flex: 1}}
        contentContainerStyle={{paddingBottom: 40, flexGrow: 1}}
        keyboardShouldPersistTaps="handled"
        data={loading ? [] : books}
        keyExtractor={book => book.id}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={5}
        ListEmptyComponent={
          loading ? (
            <LoadingState label="Đang tìm truyện..." />
          ) : (
            <EmptyState
              message={
                query.trim()
                  ? message || 'Không tìm thấy truyện phù hợp.'
                  : 'Nhập tên truyện hoặc tác giả để tìm kiếm.'
              }
            />
          )
        }
        renderItem={({item: book}) => (
          <Pressable
            key={book.id}
            style={{
              flexDirection: 'row',
              gap: 14,
              borderBottomWidth: 1,
              borderColor: '#f1f5f9',
              paddingVertical: 14,
              paddingHorizontal: 16,
              alignItems: 'center',
            }}
            onPress={() =>
              setScreen({
                name: 'detail',
                bookId: book.id,
                backScreen: {name: 'search'},
              })
            }>
            <Image
              source={coverSource(book)}
              style={{
                width: 54,
                height: 74,
                borderRadius: 6,
                backgroundColor: '#e2e8f0',
              }}
            />
            <View style={{flex: 1}}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '700',
                  color: '#1e293b',
                  marginBottom: 4,
                }}
                numberOfLines={1}>
                {book.title}
              </Text>
              <Text style={{fontSize: 12, color: '#64748b', marginBottom: 6}}>
                {book.author || 'Đang cập nhật'} •{' '}
                {book.categories?.[0] || 'Thể loại'}
              </Text>
              <Text
                style={{fontSize: 13, color: '#64748b', lineHeight: 18}}
                numberOfLines={2}>
                {book.description || 'Chưa có mô tả.'}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
