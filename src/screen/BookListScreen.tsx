import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {findBooks, listBooks} from '../services/api';
import {
  getAnyScreenCache,
  isScreenCacheFresh,
  setScreenCache,
} from '../services/screenCache';
import type {Book, Screen} from '../types';
import {AppIcon, compact, coverSource, TopAction} from './common';
import {styles} from './styles';

type FilterState = {
  sort: string;
  type?: string;
  gender?: string;
  status?: string;
  attribute?: string;
  chapters?: string;
  published?: string;
  genre?: string;
  subGenre?: string;
  character?: string;
  world?: string;
  school?: string;
};

type BookListCache = {
  books: Book[];
  filters: FilterState;
  page: number;
  hasNextPage: boolean;
};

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
  ['-latest_index', 'Số chương'],
  ['books.name', 'Tên truyện'],
] as const;

const filterSections: Array<{
  key: keyof FilterState;
  title: string;
  options: string[];
}> = [
  {key: 'type', title: 'Loại', options: ['Chuyển ngữ', 'Sáng tác']},
  {key: 'gender', title: 'Giới tính', options: ['Truyện nam', 'Truyện nữ']},
  {
    key: 'status',
    title: 'Tình trạng',
    options: ['Còn tiếp', 'Hoàn thành', 'Tạm dừng'],
  },
  {
    key: 'attribute',
    title: 'Thuộc tính',
    options: ['Chọn lọc', 'Chất lượng cao', 'Miễn phí', 'Thu phí'],
  },
  {
    key: 'chapters',
    title: 'Số chương',
    options: ['< 300', '300-600', '600-1000', '> 1000'],
  },
  {
    key: 'published',
    title: 'Ngày xuất bản',
    options: ['Trong 1 tuần', 'Trong 1 tháng', 'Trong 3 tháng', 'Trong 1 năm'],
  },
  {
    key: 'genre',
    title: 'Thể loại',
    options: [
      'Tiên Hiệp',
      'Huyền Huyễn',
      'Khoa Huyễn',
      'Võng Du',
      'Đô Thị',
      'Đồng Nhân',
      'Dã Sử',
      'Cạnh Kỹ',
      'Huyền Nghi',
      'Kiếm Hiệp',
      'Kỳ Ảo',
      'Light Novel',
    ],
  },
  {
    key: 'subGenre',
    title: 'Thể loại',
    options: [
      'Hiện Đại Ngôn Tình',
      'Huyền Huyễn Ngôn Tình',
      'Tiên Hiệp Kỳ Duyên',
      'Cổ Đại Ngôn Tình',
      'Huyền Nghi Thần Quái',
      'Khoa Huyễn Không Gian',
      'Lãng Mạn Thanh Xuân',
    ],
  },
  {
    key: 'character',
    title: 'Tính cách nhân vật chính',
    options: [
      'Điềm Đạm',
      'Nhiệt Huyết',
      'Vô Sỉ',
      'Thiết Huyết',
      'Nhẹ Nhàng',
      'Cơ Trí',
      'Lãnh Khốc',
      'Kiêu Ngạo',
      'Ngu Ngốc',
      'Giảo Hoạt',
    ],
  },
  {
    key: 'world',
    title: 'Bối cảnh thế giới',
    options: [
      'Đông Phương Huyền Huyễn',
      'Dị Thế Đại Lục',
      'Vương Triều Tranh Bá',
      'Cao Võ Thế Giới',
      'Tây Phương Kỳ Huyễn',
      'Hiện Đại Ma Pháp',
      'Hắc Ám Huyền Tưởng',
      'Lịch Sử Thần Thoại',
      'Võ Hiệp Huyễn Tưởng',
      'Cổ Võ Tương Lai',
      'Tu Chân Văn Minh',
      'Huyền Tưởng Tu Tiên',
      'Hiện Đại Tu Chân',
      'Thần Thoại Tu Chân',
      'Đô Thị Sinh Hoạt',
      'Đô Thị Dị Năng',
    ],
  },
  {
    key: 'school',
    title: 'Lưu phái',
    options: [
      'Hệ Thống',
      'Lão Gia',
      'Bàn Thờ',
      'Tùy Thân',
      'Phàm Nhân',
      'Vô Địch',
      'Xuyên Qua',
      'Nữ Cường',
      'Khế Ước',
      'Trọng Sinh',
      'Hồng Lâu',
      'Học Viện',
      'Biến Thân',
      'Cổ Ngu',
      'Chuyển Thế',
      'Xuyên Sách',
      'Đần Xuyên',
      'Phế Tài',
      'Dưỡng Thành',
      'Cơm Mềm',
      'Vô Hạn',
      'Mary Sue',
      'Cá Mặn',
      'Xây Dựng Thế Lực',
      'Xuyên Nhanh',
      'Nữ Phụ',
      'Vả Mặt',
      'Sảng Văn',
      'Xuyên Không',
      'Ngọt Sủng',
      'Ngự Thú',
      'Điền Viên',
      'Toàn Dân',
      'Mỹ Thực',
      'Phản Phái',
      'Sau Màn',
      'Thiên Tài',
    ],
  },
];

export function BookListScreen({
  setScreen,
  initialSort,
  initialTitle,
}: {
  setScreen: (screen: Screen) => void;
  initialSort?: string;
  initialTitle?: string;
}) {
  const baseCacheKey = `screen:bookList:${initialSort || ''}:${
    initialTitle || ''
  }`;
  const cached = getAnyScreenCache<BookListCache>(baseCacheKey);
  const [books, setBooks] = useState<Book[]>(cached?.books || []);
  const [loading, setLoading] = useState(!cached);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(cached?.page || 1);
  const [hasNextPage, setHasNextPage] = useState(cached?.hasNextPage ?? true);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(
    cached?.filters || {
      sort: initialSort || '-new_chap_at',
    },
  );
  const [isFiltering, setIsFiltering] = useState(false);
  const isFilteringRef = useRef(false);

  const handleSubmitFilters = (nextFilters: FilterState) => {
    const changed =
      Object.keys(nextFilters).some(
        key =>
          nextFilters[key as keyof FilterState] !==
          filters[key as keyof FilterState],
      ) ||
      Object.keys(filters).some(
        key =>
          nextFilters[key as keyof FilterState] !==
          filters[key as keyof FilterState],
      );

    if (!changed) {
      setFilterOpen(false);
      return;
    }

    isFilteringRef.current = true;
    setIsFiltering(true);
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

  useEffect(() => {
    let alive = true;
    const latestCache = getAnyScreenCache<BookListCache>(baseCacheKey);
    const sameFilters =
      JSON.stringify(latestCache?.filters) === JSON.stringify(filters);
    if (latestCache && sameFilters) {
      setBooks(latestCache.books);
      setPage(latestCache.page);
      setHasNextPage(latestCache.hasNextPage);
    }
    if (sameFilters && isScreenCacheFresh(baseCacheKey)) {
      setLoading(false);
      return () => {
        alive = false;
      };
    }
    setLoading(!latestCache);
    setBooks([]);
    setPage(1);
    setHasNextPage(true);
    findBooks({
      sort: filters.sort,
      page: 1,
      limit: 20,
      filters: buildApiFilters(filters),
    })
      .then(value => {
        if (alive) {
          setBooks(value.books);
          setHasNextPage(!!value.pagination?.next);
          setScreenCache<BookListCache>(baseCacheKey, {
            books: value.books,
            filters,
            page: 1,
            hasNextPage: !!value.pagination?.next,
          });
          if (isFilteringRef.current) {
            setFilterOpen(false);
            setIsFiltering(false);
            isFilteringRef.current = false;
          }
        }
      })
      .catch(err => {
        console.error('Error loading books in BookListScreen:', err);
        if (isFilteringRef.current) {
          setFilterOpen(false);
          setIsFiltering(false);
          isFilteringRef.current = false;
        }
        return listBooks().then(value => {
          if (alive) {
            setBooks(value);
            setScreenCache<BookListCache>(baseCacheKey, {
              books: value,
              filters,
              page: 1,
              hasNextPage: false,
            });
          }
        });
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [baseCacheKey, filters]);

  const loadMore = () => {
    if (loading || loadingMore || !hasNextPage) {
      return;
    }
    setLoadingMore(true);
    const nextPage = page + 1;
    findBooks({
      sort: filters.sort,
      page: nextPage,
      limit: 20,
      filters: buildApiFilters(filters),
    })
      .then(value => {
        setBooks(prev => {
          const nextBooks = [...prev, ...value.books];
          setScreenCache<BookListCache>(baseCacheKey, {
            books: nextBooks,
            filters,
            page: nextPage,
            hasNextPage: !!value.pagination?.next,
          });
          return nextBooks;
        });
        setPage(nextPage);
        setHasNextPage(!!value.pagination?.next);
      })
      .catch(err => {
        console.error('Error loading more books in BookListScreen:', err);
      })
      .finally(() => {
        setLoadingMore(false);
      });
  };

  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.bookListTop}>
        <TopAction icon="back" onPress={() => setScreen({name: 'explore'})} />
        <Text style={styles.bookListTitle}>
          {initialTitle || 'Danh Sách Truyện'}
        </Text>
        <TopAction icon="filter" onPress={() => setFilterOpen(true)} />
      </View>
      <ScrollView
        contentContainerStyle={styles.bookListContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={400}
        onScroll={event => {
          const {layoutMeasurement, contentOffset, contentSize} =
            event.nativeEvent;
          const isNearBottom =
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 100;
          if (isNearBottom) {
            loadMore();
          }
        }}>
        {loading && books.length === 0 ? (
          <ActivityIndicator
            style={styles.loading}
            color="#1b6f96"
            size="large"
          />
        ) : null}
        {books.map((book, index) => (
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
                {(book.categories || ['Huyền Huyễn'])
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
              <Text style={styles.bookListMeta}>
                ★{' '}
                {book.reviewScore && Number(book.reviewScore) > 0
                  ? Number(book.reviewScore).toFixed(1)
                  : '4.9'}{' '}
                <AppIcon name="book" size={12} color="#999" />{' '}
                {book.chapterCount || 0}
              </Text>
            </View>
          </Pressable>
        ))}
        {loadingMore ? (
          <ActivityIndicator style={{marginVertical: 12}} />
        ) : null}
      </ScrollView>
      {filterOpen ? (
        <FilterSheet
          filters={filters}
          setFilters={handleSubmitFilters}
          onClose={() => setFilterOpen(false)}
          isLoading={isFiltering}
        />
      ) : null}
    </SafeAreaView>
  );
}

function FilterSheet({
  filters,
  setFilters,
  onClose,
  isLoading,
}: {
  filters: FilterState;
  setFilters: (filters: FilterState) => void;
  onClose: () => void;
  isLoading: boolean;
}) {
  const [draft, setDraft] = useState(filters);

  function choose(key: keyof FilterState, value: string) {
    setDraft(current => {
      const prev = current[key];
      if (!prev) {
        return {...current, [key]: value};
      }
      const parts = prev.split(',').filter(Boolean);
      if (parts.includes(value)) {
        const nextParts = parts.filter(p => p !== value);
        let nextValue: string | undefined = nextParts.length
          ? nextParts.join(',')
          : undefined;
        if (key === 'sort' && !nextValue) {
          nextValue = '-new_chap_at';
        }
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
    <View style={styles.filterOverlay}>
      <Pressable
        style={styles.filterScrim}
        onPress={isLoading ? undefined : onClose}
      />
      <View style={styles.filterSheet}>
        <ScrollView
          contentContainerStyle={styles.filterSheetContent}
          scrollEnabled={!isLoading}
          showsVerticalScrollIndicator={false}>
          <FilterSection title="Sắp xếp">
            {sortOptions.map(([value, label]) => (
              <FilterChip
                key={value}
                label={label}
                active={
                  draft.sort ? draft.sort.split(',').includes(value) : false
                }
                onPress={() => !isLoading && choose('sort', value)}
              />
            ))}
          </FilterSection>
          {filterSections.map(section => (
            <FilterSection
              key={`${section.key}-${section.title}`}
              title={section.title}>
              {section.options.map(option => (
                <FilterChip
                  key={option}
                  label={option}
                  active={
                    draft[section.key]
                      ? draft[section.key]!.split(',').includes(option)
                      : false
                  }
                  onPress={() => !isLoading && choose(section.key, option)}
                />
              ))}
            </FilterSection>
          ))}
          <View style={styles.filterBottomSpacer} />
        </ScrollView>
        <Pressable
          style={[styles.filterSubmit, isLoading && {opacity: 0.7}]}
          disabled={isLoading}
          onPress={() => {
            setFilters(draft);
          }}>
          {isLoading ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.filterSubmitText}>Gửi</Text>
          )}
        </Pressable>
      </View>
    </View>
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

const genreMap: Record<string, string> = {
  'Tiên Hiệp': '2',
  'Huyền Huyễn': '3',
  'Khoa Huyễn': '4',
  'Võng Du': '5',
  'Đô Thị': '6',
  'Đồng Nhân': '7',
  'Dã Sử': '8',
  'Cạnh Kỹ': '9',
  'Huyền Nghi': '11',
  'Kiếm Hiệp': '12',
  'Kỳ Ảo': '20',
  'Light Novel': '22',
  'Hiện Đại Ngôn Tình': '10',
  'Huyền Huyễn Ngôn Tình': '13',
  'Tiên Hiệp Kỳ Duyên': '14',
  'Cổ Đại Ngôn Tình': '15',
  'Huyền Nghi Thần Quái': '16',
  'Khoa Huyễn Không Gian': '17',
  'Lãng Mạn Thanh Xuân': '18',
};

const tagMap: Record<string, string> = {
  // Character
  'Điềm Đạm': '1',
  'Nhiệt Huyết': '2',
  'Vô Sỉ': '3',
  'Thiết Huyết': '4',
  'Nhẹ Nhàng': '5',
  'Cơ Trí': '6',
  'Lãnh Khốc': '7',
  'Kiêu Ngạo': '8',
  'Ngu Ngốc': '9',
  'Giảo Hoạt': '10',

  // World
  'Đông Phương Huyền Huyễn': '11',
  'Dị Thế Đại Lục': '12',
  'Vương Triều Tranh Bá': '13',
  'Cao Võ Thế Giới': '14',
  'Tây Phương Kỳ Huyễn': '15',
  'Hiện Đại Ma Pháp': '16',
  'Hắc Ám Huyền Tưởng': '17',
  'Hắc Ám Huyễn Tưởng': '17',
  'Lịch Sử Thần Thoại': '18',
  'Võ Hiệp Huyễn Tưởng': '19',
  'Cổ Võ Tương Lai': '20',
  'Tu Chân Văn Minh': '21',
  'Huyền Tưởng Tu Tiên': '22',
  'Huyễn Tưởng Tu Tiên': '22',
  'Hiện Đại Tu Chân': '23',
  'Thần Thoại Tu Chân': '24',
  'Đô Thị Sinh Hoạt': '27',
  'Đô Thị Dị Năng': '28',

  // School
  'Hệ Thống': '57',
  'Lão Gia': '58',
  'Bàn Thờ': '59',
  'Tùy Thân': '60',
  'Phàm Nhân': '61',
  'Vô Địch': '62',
  'Xuyên Qua': '63',
  'Nữ Cường': '64',
  'Khế Ước': '65',
  'Trọng Sinh': '66',
  'Hồng Lâu': '67',
  'Học Viện': '68',
  'Biến Thân': '69',
  'Cổ Ngu': '70',
  'Chuyển Thế': '71',
  'Xuyên Sách': '72',
  'Đần Xuyên': '73',
  'Đàn Xuyên': '73',
  'Phế Tài': '74',
  'Dưỡng Thành': '75',
  'Cơm Mềm': '76',
  'Vô Hạn': '77',
  'Mary Sue': '78',
  'Cá Mặn': '79',
  'Xây Dựng Thế Lực': '80',
  'Xuyên Nhanh': '81',
  'Nữ Phụ': '82',
  'Vả Mặt': '83',
  'Sảng Văn': '84',
  'Xuyên Không': '85',
  'Ngọt Sủng': '89',
  'Ngự Thú': '90',
  'Điền Viên': '91',
  'Toàn Dân': '92',
  'Mỹ Thực': '95',
  'Phản Phái': '96',
  'Sau Màn': '97',
  'Thiên Tài': '98',
};

const genderMap: Record<string, string> = {
  'Truyện nam': '1',
  'Truyện nữ': '2',
};

const typeMap: Record<string, string> = {
  'Chuyển ngữ': '1',
  'Sáng tác': '2',
};

const statusMap: Record<string, string> = {
  'Còn tiếp': '1',
  'Hoàn thành': '2',
  'Tạm dừng': '3',
};

const attributeMap: Record<string, string> = {
  'Chọn lọc': 'picked',
  'Chất lượng cao': 'quality',
  'Miễn phí': 'free',
  'Thu phí': 'vip',
};

const chapterMap: Record<string, string> = {
  '< 300': '0,301',
  '300-600': '300,601',
  '600-1000': '600,1001',
  '> 1000': '1000,20000',
};

const dateMap: Record<string, string> = {
  'Trong 1 tuần': '7',
  'Trong 1 tháng': '30',
  'Trong 3 tháng': '90',
  'Trong 1 năm': '365',
};

function buildApiFilters(filters: FilterState) {
  const apiFilters: Record<string, string | number | undefined> = {};

  if (filters.gender) {
    const ids = filters.gender
      .split(',')
      .map(name => genderMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.gender = ids.join(',');
    }
  }

  if (filters.type) {
    const ids = filters.type
      .split(',')
      .map(name => typeMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.kind = ids.join(',');
    }
  }

  if (filters.status) {
    const ids = filters.status
      .split(',')
      .map(name => statusMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.status = ids.join(',');
    }
  }

  if (filters.attribute) {
    const ids = filters.attribute
      .split(',')
      .map(name => attributeMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.type = ids.join(',');
    }
  }

  if (filters.chapters) {
    const ids = filters.chapters
      .split(',')
      .map(name => chapterMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.chapter = ids.join(',');
    }
  }

  if (filters.published) {
    const ids = filters.published
      .split(',')
      .map(name => dateMap[name])
      .filter(Boolean);
    if (ids.length > 0) {
      apiFilters.date = ids.join(',');
    }
  }

  // Genres
  const selectedGenres: string[] = [];
  if (filters.genre) {
    selectedGenres.push(...filters.genre.split(','));
  }
  if (filters.subGenre) {
    selectedGenres.push(...filters.subGenre.split(','));
  }
  const genreIds = selectedGenres.map(name => genreMap[name]).filter(Boolean);
  if (genreIds.length > 0) {
    apiFilters['genres.id'] = genreIds.join(',');
  }

  // Tags
  const selectedTags: string[] = [];
  if (filters.character) {
    selectedTags.push(...filters.character.split(','));
  }
  if (filters.world) {
    selectedTags.push(...filters.world.split(','));
  }
  if (filters.school) {
    selectedTags.push(...filters.school.split(','));
  }
  const tagIds = selectedTags.map(name => tagMap[name]).filter(Boolean);
  if (tagIds.length > 0) {
    apiFilters['tags.id'] = tagIds.join(',');
  }

  return apiFilters;
}
