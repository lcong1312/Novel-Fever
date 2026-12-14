import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Modal,
  FlatList,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {findBooks, getBookOptions} from '../services/api';
import {usePagedBooks} from '../services/usePagedBooks';
import {ListRefreshFeedback, ListMoreFeedback} from './PagedListFeedback';
import {getAnyScreenCache, setScreenCache} from '../services/screenCache';
import type {Screen} from '../types';
import {AppIcon, coverSource, TopAction} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';
import {LoadingState, EmptyState} from './LoadingState';

type FilterState = {
  sort: string;
  type?: string;
  gender?: string;
  status?: string;
  attribute?: string;
  chapters?: string;
  published?: string;
  genre?: string;
  character?: string;
  world?: string;
  school?: string;
};

type BookListCache = {filters: FilterState};

const sortOptions = [
  ['-new_chap_at', 'Mới lên chương'],
  ['-published_at', 'Mới đăng'],
  ['-view_count', 'Lượt đọc'],
  ['-weekly_view_count', 'Lượt đọc tuần'],
  ['-vote_count', 'Lượt đề cử'],
  ['-weekly_vote_count', 'Lượt đề cử tuần'],
  ['-comment_count', 'Lượt bình luận'],
  ['-weekly_comment_count', 'Lượt bình luận tuần'],
  ['-bookmark_count', 'Lượt đánh dấu'],
  ['-review_score', 'Lượt đánh giá'],
  ['review_score', 'Điểm đánh giá'],
  ['-chapter_count', 'Số chương'],
  ['books.name', 'Tên truyện'],
] as const;

const sectionTitles = {
  type: 'Loại',
  gender: 'Giới tính',
  status: 'Tình trạng',
  attribute: 'Thuộc tính',
  chapters: 'Số chương',
  published: 'Ngày xuất bản',
  genre: 'Thể loại',
  character: 'Tính cách nhân vật chính',
  world: 'Bối cảnh thế giới',
  school: 'Lưu phái',
} as const;

const chapterRanges: Record<string, string> = {
  '< 300': '0,299',
  '300-599': '300,599',
  '600-1000': '600,1000',
  '> 1000': '1001,2147483647',
};
const dateRanges: Record<string, number> = {
  'Trong 1 tuần': 7,
  'Trong 1 tháng': 30,
  'Trong 3 tháng': 90,
  'Trong 1 năm': 365,
};
type Facets = Record<string, string[]>;

export function BookListScreen({
  setScreen,
  initialSort,
  initialTitle,
}: {
  setScreen: (screen: Screen) => void;
  initialSort?: string;
  initialTitle?: string;
}) {
  const {goBack} = useNavigation();
  const baseCacheKey = `screen:bookList:v4:${initialSort || ''}:${
    initialTitle || ''
  }`;
  const cached = getAnyScreenCache<BookListCache>(baseCacheKey);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(
    cached?.filters || {
      sort: initialSort || '-new_chap_at',
    },
  );
  const queryKey = JSON.stringify(
    Object.entries(filters)
      .filter(([, value]) => value !== undefined && value !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const loadPage = useCallback(
    (page: number) =>
      findBooks({
        sort: filters.sort,
        page,
        limit: 20,
        filters: buildApiFilters(filters),
      }),
    [filters],
  );
  const list = usePagedBooks(`${baseCacheKey}:v3:${queryKey}`, loadPage);
  useEffect(() => {
    setScreenCache<BookListCache>(baseCacheKey, {filters});
  }, [baseCacheKey, filters]);

  const handleSubmitFilters = (nextFilters: FilterState) => {
    setFilterOpen(false);
    setFilters(nextFilters);
  };

  const filterSummary = useMemo(
    () =>
      Object.entries(filters)
        .filter(([key, value]) => key !== 'sort' && value)
        .map(([, value]) => value)
        .join(' · '),
    [filters],
  );

  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.bookListTop}>
        <TopAction icon="back" onPress={() => goBack({name: 'explore'})} />
        <Text style={styles.bookListTitle}>
          {initialTitle || 'Danh Sách Truyện'}
        </Text>
        <TopAction icon="filter" onPress={() => setFilterOpen(true)} />
      </View>
      <FlatList
        showsVerticalScrollIndicator={false}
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
            {filterSummary ? (
              <Text style={{padding: 16, color: '#64748b'}}>
                {filterSummary}
              </Text>
            ) : null}
          </View>
        }
        style={{flex: 1}}
        contentContainerStyle={[styles.bookListContent, {flexGrow: 1}]}
        data={list.books}
        keyExtractor={book => book.id}
        initialNumToRender={10}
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
        ListEmptyComponent={
          list.loading ? (
            <LoadingState label="Đang tải danh sách truyện..." />
          ) : (
            <EmptyState
              message={list.error || 'Không có truyện phù hợp với bộ lọc.'}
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
            style={styles.bookListRow}
            onPress={() =>
              setScreen({
                name: 'detail',
                bookId: book.id,
                backScreen: {
                  name: 'bookList',
                  sort: initialSort,
                  title: initialTitle,
                },
              })
            }>
            <Image source={coverSource(book)} style={styles.bookListCover} />
            <View style={styles.bookListInfo}>
              <Text style={styles.bookListTags} numberOfLines={1}>
                {(book.categories || [])
                  .slice(0, 2)
                  .map(item => `#${item.toUpperCase()}`)
                  .join('  ')}
              </Text>
              <Text style={styles.bookListName} numberOfLines={2}>
                {book.title}
              </Text>
              <Text style={styles.bookListAuthor} numberOfLines={1}>
                {book.author || 'Đang cập nhật'}
              </Text>
              <View
                style={{flexDirection: 'row', alignItems: 'center', gap: 5}}>
                <AppIcon name="star" size={14} color="#d4a34b" />
                <Text style={styles.bookListMeta}>
                  {book.reviewScore && Number(book.reviewScore) > 0
                    ? Number(book.reviewScore).toFixed(1)
                    : '—'}
                </Text>
                <AppIcon name="book" size={14} color="#999" />
                <Text style={styles.bookListMeta}>
                  {book.chapterCount || 0} chương
                </Text>
              </View>
            </View>
          </Pressable>
        )}
      />
      {filterOpen ? (
        <FilterSheet
          filters={filters}
          setFilters={handleSubmitFilters}
          onClose={() => setFilterOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function FilterSheet({
  filters,
  setFilters,
  onClose,
}: {
  filters: FilterState;
  setFilters: (filters: FilterState) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);

  const [facets, setFacets] = useState<Facets>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(false);
    getBookOptions()
      .then(result => {
        if (!result.data?.facets) throw new Error('Thiếu dữ liệu bộ lọc');
        if (active) setFacets(result.data.facets);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const options: Record<keyof typeof sectionTitles, string[] | undefined> = {
    ...facets,
    type: facets?.kind,
    gender: facets?.gender,
    status: facets?.status,
    attribute: ['Miễn phí'],
    chapters: Object.keys(chapterRanges),
    published: Object.keys(dateRanges),
    genre: facets?.genre,
    character: facets?.character,
    world: facets?.world,
    school: facets?.school,
  };

  function choose(key: keyof FilterState, value: string) {
    if (key === 'sort') {
      setDraft(current => ({...current, sort: value}));
      return;
    }
    setDraft(current => {
      const prev = current[key];
      if (!prev) {
        return {...current, [key]: value};
      }
      const parts = prev.split(',').filter(Boolean);
      if (parts.includes(value)) {
        const nextParts = parts.filter(p => p !== value);
        const nextValue: string | undefined = nextParts.length
          ? nextParts.join(',')
          : undefined;
        return {
          ...current,
          [key]: nextValue,
        } as FilterState;
      } else {
        return {
          ...current,
          [key]: [...parts, value].join(','),
        };
      }
    });
  }

  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.filterOverlay}>
        <Pressable style={styles.filterScrim} onPress={onClose} />
        <View style={styles.filterSheet}>
          <ScrollView
            contentContainerStyle={styles.filterSheetContent}
            scrollEnabled
            showsVerticalScrollIndicator={false}>
            <FilterSection title="Sắp xếp">
              {sortOptions.map(([value, label]) => (
                <FilterChip
                  key={value}
                  label={label}
                  active={
                    draft.sort ? draft.sort.split(',').includes(value) : false
                  }
                  onPress={() => choose('sort', value)}
                />
              ))}
            </FilterSection>
            {error ? (
              <Pressable onPress={() => setAttempt(value => value + 1)}>
                <Text>Không tải được bộ lọc. Chạm để thử lại.</Text>
              </Pressable>
            ) : null}
            {(
              Object.keys(sectionTitles) as Array<keyof typeof sectionTitles>
            ).map(key => {
              const selected = draft[key]?.split(',').filter(Boolean) || [];
              const values = [
                ...new Set([...(options[key] || []), ...selected]),
              ];
              return (
                <FilterSection key={key} title={sectionTitles[key]}>
                  {key === 'published' ? (
                    <Text>Ngày truyện được thêm vào danh mục</Text>
                  ) : null}
                  {values.map(option => (
                    <FilterChip
                      key={option}
                      label={option}
                      active={selected.includes(option)}
                      onPress={() => choose(key, option)}
                    />
                  ))}
                  {!values.length && !error ? (
                    <Text>
                      {facets ? 'Nguồn chưa có dữ liệu' : 'Đang tải…'}
                    </Text>
                  ) : null}
                </FilterSection>
              );
            })}
            <View style={styles.filterBottomSpacer} />
          </ScrollView>
          <Pressable
            style={styles.filterSubmit}
            onPress={() => {
              setFilters(draft);
            }}>
            <Text style={styles.filterSubmitText}>Gửi</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function FilterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.filterSection}>
      <Text style={styles.filterSectionTitle}>{title}</Text>
      <View style={styles.filterChipWrap}>{children}</View>
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.filterChip, active && styles.filterChipActive]}
      onPress={onPress}>
      <Text
        style={[styles.filterChipText, active && styles.filterChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function buildApiFilters(filters: FilterState) {
  const ranges = filters.chapters
    ?.split(',')
    .map(label => chapterRanges[label])
    .filter(Boolean);
  const days = filters.published
    ?.split(',')
    .map(label => dateRanges[label])
    .filter(Boolean);
  return {
    kind: filters.type,
    gender: filters.gender,
    status: filters.status,
    type: filters.attribute,
    chapter: ranges?.join(','),
    date: days?.length ? Math.max(...days) : undefined,
    genre: filters.genre,
    character: filters.character,
    world: filters.world,
    school: filters.school,
  };
}
