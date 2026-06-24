import React, {useEffect, useMemo, useState} from 'react';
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
  {key: 'status', title: 'Tình trạng', options: ['Còn tiếp', 'Hoàn thành', 'Tạm dừng']},
  {key: 'attribute', title: 'Thuộc tính', options: ['Chọn lọc', 'Chất lượng cao', 'Miễn phí', 'Thu phí']},
  {key: 'chapters', title: 'Số chương', options: ['< 300', '300-600', '600-1000', '> 1000']},
  {key: 'published', title: 'Ngày xuất bản', options: ['Trong 1 tuần', 'Trong 1 tháng', 'Trong 3 tháng', 'Trong 1 năm']},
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
    options: ['Điềm Đạm', 'Nhiệt Huyết', 'Vô Sỉ', 'Thiết Huyết', 'Nhẹ Nhàng', 'Cơ Trí', 'Lãnh Khốc', 'Kiêu Ngạo', 'Ngu Ngốc', 'Giảo Hoạt'],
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

export function BookListScreen({setScreen}: {setScreen: (screen: Screen) => void}) {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({sort: '-new_chap_at'});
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
    setLoading(true);
    findBooks({
      sort: filters.sort,
      limit: 30,
      filters: buildApiFilters(filters),
    })
      .then(value => {
        if (alive) {
          setBooks(value.books);
        }
      })
      .catch(() => listBooks().then(value => alive && setBooks(value)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [filters]);

  return (
    <SafeAreaView style={styles.app}>
      <View style={styles.bookListTop}>
        <TopAction onPress={() => setScreen({name: 'explore'})}>‹</TopAction>
        <Text style={styles.bookListTitle}>Danh Sách Truyện</Text>
        <TopAction icon="filter" onPress={() => setFilterOpen(true)} />
      </View>
      {filterSummary ? (
        <Text style={styles.bookListSummary} numberOfLines={1}>
          {filterSummary}
        </Text>
      ) : null}
      <ScrollView contentContainerStyle={styles.bookListContent}>
        {loading ? <ActivityIndicator style={styles.loading} /> : null}
        {books.map(book => (
          <Pressable
            key={book.id}
            style={styles.bookListRow}
            onPress={() => setScreen({name: 'detail', bookId: book.id})}>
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
                ☆ {book.reviewScore || '4.9'}   ▣ {compact(book.viewCount || book.voteCount)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {filterOpen ? (
        <FilterSheet
          filters={filters}
          setFilters={setFilters}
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
    setDraft(current => ({
      ...current,
      [key]: current[key] === value ? undefined : value,
    }));
  }

  return (
    <View style={styles.filterOverlay}>
      <Pressable style={styles.filterScrim} onPress={onClose} />
      <View style={styles.filterSheet}>
        <ScrollView contentContainerStyle={styles.filterSheetContent}>
          <FilterSection title="Sắp xếp">
            {sortOptions.map(([value, label]) => (
              <FilterChip
                key={value}
                label={label}
                active={draft.sort === value}
                onPress={() => setDraft(current => ({...current, sort: value}))}
              />
            ))}
          </FilterSection>
          {filterSections.map(section => (
            <FilterSection key={`${section.key}-${section.title}`} title={section.title}>
              {section.options.map(option => (
                <FilterChip
                  key={option}
                  label={option}
                  active={draft[section.key] === option}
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
            onClose();
          }}>
          <Text style={styles.filterSubmitText}>Gửi</Text>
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
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
        {label}
      </Text>
      {active ? (
        <View style={styles.filterCheck}>
          <AppIcon name="plus" size={17} />
        </View>
      ) : null}
    </Pressable>
  );
}

function buildApiFilters(filters: FilterState) {
  const apiFilters: Record<string, string | number | undefined> = {};
  if (filters.gender === 'Truyện nam') {
    apiFilters.sex = 1;
  }
  if (filters.gender === 'Truyện nữ') {
    apiFilters.sex = 2;
  }
  if (filters.type === 'Chuyển ngữ') {
    apiFilters.kind = 1;
  }
  if (filters.type === 'Sáng tác') {
    apiFilters.kind = 2;
  }
  if (filters.status) {
    apiFilters.status = filters.status;
  }
  if (filters.genre) {
    apiFilters.genre = filters.genre;
  }
  if (filters.subGenre) {
    apiFilters.tag = filters.subGenre;
  }
  if (filters.character) {
    apiFilters.character = filters.character;
  }
  if (filters.world) {
    apiFilters.world = filters.world;
  }
  if (filters.school) {
    apiFilters.school = filters.school;
  }
  return apiFilters;
}
