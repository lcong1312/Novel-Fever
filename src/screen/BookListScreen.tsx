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
import {findBooks} from '../services/api';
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
  subGenre?: string;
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
  const {goBack} = useNavigation();
  const baseCacheKey = `screen:bookList:${initialSort || ''}:${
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
                    onPress={() => choose(section.key, option)}
                  />
                ))}
              </FilterSection>
            ))}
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
