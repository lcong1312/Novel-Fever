import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {getEpubBooks, type AdminEpubBook} from '../services/api';
import {confirmEpubDeletion} from '../services/epub';
import {getAuthToken} from '../services/storage';
import {useNavigation} from '../services/NavigationContext';
import type {Screen} from '../types';
import {AppIcon, BookCover, TopAction} from './common';
import {EmptyState, LoadingState} from './LoadingState';

type Results = Awaited<ReturnType<typeof getEpubBooks>> & {token: string};
const blue = '#126e95';
const red = '#ae392d';

function loadError(error: unknown) {
  switch ((error as {status?: number})?.status) {
    case 401:
      return 'Phiên đã hết hạn. Hãy đăng nhập lại.';
    case 403:
      return 'Chỉ quản trị viên mới có quyền quản lý EPUB.';
    case 404:
      return 'Máy chủ chưa cập nhật Danh sách EPUB.';
    default:
      return 'Không tải được danh sách. Hãy kiểm tra kết nối và thử lại.';
  }
}

export function EpubListScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const {goBack} = useNavigation();
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<Results>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<AdminEpubBook>();
  const [deleting, setDeleting] = useState(false);
  const request = useRef<symbol>();
  const pendingDelete = useRef(false);
  const q = search.trim();

  const load = useCallback(
    async (page = 1) => {
      const current = Symbol();
      request.current = current;
      setLoading(true);
      setError('');
      try {
        const token = await getAuthToken();
        if (!token) {
          throw Object.assign(new Error('Cần đăng nhập.'), {status: 401});
        }
        const data = await getEpubBooks(token, page, q);
        if (current !== request.current) return;
        setResult(prev => {
          if (page === 1 || prev?.token !== token) return {...data, token};
          const byId = new Map(prev.books.map(b => [b.id, b]));
          data.books.forEach(b => byId.set(b.id, b));
          return {...data, token, books: [...byId.values()]};
        });
      } catch (e) {
        if (current !== request.current) return;
        setResult(undefined);
        setError(loadError(e));
      } finally {
        if (current === request.current) setLoading(false);
      }
    },
    [q],
  );

  useEffect(() => {
    setResult(undefined);
    setLoading(true);
    setNotice('');
    const timer = q ? setTimeout(() => void load(), 300) : undefined;
    if (!q) void load();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      request.current = undefined;
    };
  }, [q, load]);

  async function confirm() {
    if (!result || !selected || pendingDelete.current) return;
    pendingDelete.current = true;
    setDeleting(true);
    try {
      await confirmEpubDeletion(result.token, selected);
      setNotice('Đã xóa “' + selected.title + '”.');
    } catch (e) {
      const status = (e as {status?: number})?.status;
      if (status === 401 || status === 403) {
        setResult(undefined);
        setError(loadError(e));
        return;
      }
      setNotice(
        status === 409
          ? 'Truyện đã thay đổi. Hãy kiểm tra lại số chương trước khi xóa.'
          : status === 404
          ? 'Truyện không còn trong danh sách EPUB.'
          : 'Chưa xác nhận được kết quả xóa. Hãy kiểm tra lại danh sách.',
      );
    } finally {
      pendingDelete.current = false;
      setSelected(undefined);
      setDeleting(false);
    }
    setResult(undefined);
    await load();
  }

  function row({item}: {item: AdminEpubBook}) {
    return (
      <View style={s.row}>
        <Pressable
          style={s.book}
          accessibilityRole="button"
          onPress={() =>
            setScreen({
              name: 'detail',
              bookId: item.id,
              backScreen: {name: 'epubList'},
            })
          }>
          <BookCover book={item} style={s.cover} />
          <View style={s.details}>
            <Text numberOfLines={2} style={s.title}>
              {item.title}
            </Text>
            <Text numberOfLines={1} style={s.author}>
              {item.author || 'Chưa rõ tác giả'}
            </Text>
            <Text numberOfLines={1} style={s.chapters}>
              {item.chapterCount} chương
            </Text>
            {item.canDelete ? (
              item.ownerName ? (
                <Text style={s.meta} numberOfLines={1}>
                  Người nhập · {item.ownerName}
                </Text>
              ) : null
            ) : (
              <View style={s.protected}>
                <AppIcon name="lock" size={14} color="#476174" />
                <Text style={s.lockText}>Được bảo vệ</Text>
              </View>
            )}
          </View>
        </Pressable>
        {item.canDelete && (
          <Pressable
            accessibilityLabel={'Xóa ' + item.title}
            accessibilityRole="button"
            disabled={loading}
            style={s.trash}
            onPress={() => {
              setNotice('');
              setSelected(item);
            }}>
            <AppIcon name="trash" color={red} size={21} />
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={s.page}>
      <View style={s.header}>
        <TopAction icon="back" onPress={() => goBack({name: 'profile'})} />
        <Text style={s.heading}>Danh sách EPUB</Text>
        {result && <Text style={s.count}>{result.total} truyện</Text>}
      </View>
      <View style={s.search}>
        <AppIcon name="search" size={20} color="#617687" />
        <TextInput
          style={s.input}
          placeholder="Tìm tên truyện hoặc tác giả"
          placeholderTextColor="#617687"
          value={search}
          onChangeText={setSearch}
          maxLength={150}
          autoCorrect={false}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable
            accessibilityLabel="Xóa từ khóa"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setSearch('')}>
            <AppIcon name="close" color="#617687" size={19} />
          </Pressable>
        )}
      </View>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={s.notice}>
          {notice}
        </Text>
      ) : null}
      {loading && !result ? (
        <LoadingState label="Đang tải danh sách EPUB…" />
      ) : error ? (
        <EmptyState message={error} onRetry={() => void load()} />
      ) : (
        <FlatList
          data={result?.books}
          keyExtractor={item => item.id}
          renderItem={row}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onRefresh={() => void load()}
          refreshing={loading}
          ListEmptyComponent={
            <EmptyState
              message={
                q
                  ? 'Không tìm thấy truyện phù hợp.'
                  : 'Chưa có truyện nào được nhập từ EPUB.'
              }
            />
          }
          ListFooterComponent={
            result?.next ? (
              <Pressable
                accessibilityRole="button"
                style={s.more}
                disabled={loading}
                onPress={() => void load(result.next!)}>
                <Text style={s.chapters}>Tải thêm</Text>
              </Pressable>
            ) : null
          }
        />
      )}
      {selected && (
        <Modal
          transparent
          animationType="fade"
          visible
          onRequestClose={() => {
            if (!pendingDelete.current) setSelected(undefined);
          }}>
          <View style={s.shade}>
            <View style={s.dialog}>
              <ScrollView contentContainerStyle={s.body}>
                <View style={s.warning}>
                  <AppIcon name="trash" size={27} color={red} />
                </View>
                <Text style={s.question}>Xóa truyện EPUB?</Text>
                <Text style={s.name}>{selected.title}</Text>
                {selected.author ? (
                  <Text style={s.author}>{selected.author}</Text>
                ) : null}
                <Text style={s.explanation}>
                  Truyện và toàn bộ {selected.chapterCount} chương sẽ bị xóa
                  khỏi kho chung và Tủ Truyện của mọi tài khoản. Không thể hoàn
                  tác.
                </Text>
                <View style={s.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Hủy"
                    style={s.cancel}
                    disabled={deleting}
                    onPress={() => setSelected(undefined)}>
                    <Text style={s.cancelText}>Hủy</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Xóa truyện"
                    style={s.confirm}
                    disabled={deleting}
                    onPress={confirm}>
                    {deleting ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={s.confirmText}>Xóa truyện</Text>
                    )}
                  </Pressable>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#f6f9fb'},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 15,
    paddingVertical: 14,
    gap: 10,
  },
  heading: {flex: 1, fontSize: 20, fontWeight: '700', color: '#152f43'},
  count: {
    fontSize: 13,
    fontWeight: '600',
    color: blue,
    backgroundColor: '#e4f4fa',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dae6ed',
    margin: 16,
    borderRadius: 15,
    paddingHorizontal: 14,
    gap: 10,
  },
  input: {
    flex: 1,
    minHeight: 46,
    color: '#183448',
    fontSize: 15,
    paddingVertical: 10,
  },
  list: {paddingHorizontal: 16, paddingBottom: 32, flexGrow: 1},
  notice: {
    marginHorizontal: 18,
    marginBottom: 14,
    color: '#214e6a',
    fontSize: 15,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    backgroundColor: '#fff',
    borderColor: '#e1ebf1',
    borderWidth: 1,
    borderRadius: 17,
    marginBottom: 12,
    gap: 8,
  },
  book: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 13},
  cover: {width: 65, height: 94, borderRadius: 8},
  details: {flex: 1, gap: 4},
  title: {fontWeight: '700', fontSize: 16, lineHeight: 21, color: '#142f44'},
  author: {fontSize: 14, color: '#526a7b'},
  chapters: {fontSize: 14, fontWeight: '600', color: blue},
  meta: {fontSize: 12, color: '#526a7b'},
  protected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 7,
    backgroundColor: '#edf3f6',
  },
  lockText: {color: '#476174', fontSize: 12, fontWeight: '600', flexShrink: 1},
  trash: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#fff0ed',
  },
  more: {padding: 15, alignItems: 'center'},
  shade: {
    flex: 1,
    backgroundColor: 'rgba(11,28,46,0.50)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  dialog: {
    width: '100%',
    maxWidth: 395,
    maxHeight: '90%',
    borderRadius: 24,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  body: {padding: 23, alignItems: 'center'},
  warning: {
    width: 54,
    height: 54,
    backgroundColor: '#ffebe6',
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  question: {
    fontSize: 20,
    color: '#152f43',
    fontWeight: '700',
    marginTop: 13,
    textAlign: 'center',
  },
  name: {
    color: '#215270',
    fontSize: 17,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 4,
    textAlign: 'center',
  },
  explanation: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475b6b',
    marginTop: 15,
    textAlign: 'center',
  },
  actions: {flexDirection: 'row', alignSelf: 'stretch', marginTop: 22, gap: 12},
  cancel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef3f6',
    padding: 14,
    borderRadius: 13,
  },
  cancelText: {fontSize: 15, color: '#466071', fontWeight: '600'},
  confirm: {
    flex: 1.35,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: red,
    padding: 14,
    borderRadius: 13,
  },
  confirmText: {fontSize: 15, color: '#fff', fontWeight: '700'},
});
