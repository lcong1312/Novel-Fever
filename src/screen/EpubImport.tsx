import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DocumentPicker from 'react-native-document-picker';
import {getAuthToken} from '../services/storage';
import {
  cancelEpub,
  confirmEpub,
  previewEpub,
  type ImportPreview,
} from '../services/epub';
import {AppIcon} from './Icon';
import {styles} from './styles';

const labels = {
  create: 'Nhập truyện mới',
  keep: 'Thêm vào Tủ Truyện',
  append: 'Nối chương mới',
  replace: 'Thay toàn bộ chương',
};

function describe(item: ImportPreview) {
  if (item.action === 'replace')
    return (
      'Các chương cuối không khớp. Toàn bộ ' +
      item.existing +
      ' chương cũ sẽ bị xóa và thay bằng nội dung EPUB cho tất cả người đọc.'
    );
  if (item.action === 'append')
    return (
      'Giữ nguyên ' +
      item.existing +
      ' chương hiện có và nối thêm ' +
      (item.count - item.existing) +
      ' chương từ EPUB.'
    );
  if (item.action === 'keep')
    return 'Kho truyện đã có bản bằng hoặc dài hơn. Giữ nguyên nội dung và thêm truyện vào tủ của bạn.';
  return 'Truyện sẽ được thêm vào kho chung và mục Đánh dấu trong Tủ Truyện của bạn.';
}

export function EpubImport({openLibrary}: {openLibrary: () => void}) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<ImportPreview>();
  const [done, setDone] = useState(false);
  const token = useRef('');
  const alive = useRef(true);
  const picking = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const replacing = preview?.action === 'replace';
  async function pick() {
    if (picking.current) return;
    picking.current = true;
    try {
      const file = await DocumentPicker.pickSingle({
        type:
          Platform.OS === 'ios'
            ? 'org.idpf.epub-container'
            : DocumentPicker.types.allFiles,
      });
      if (!alive.current) return;
      setBusy('Đang kiểm tra EPUB…');
      token.current = (await getAuthToken()) || '';
      if (!token.current)
        throw new Error('Vui lòng đăng nhập lại để nhập EPUB.');
      const result = await previewEpub(token.current, file);
      if (alive.current) setPreview(result);
      else void cancelEpub(token.current, result);
    } catch (err) {
      if (alive.current && !DocumentPicker.isCancel(err))
        setError(err instanceof Error ? err.message : 'Không mở được EPUB.');
    } finally {
      picking.current = false;
      if (alive.current) setBusy('');
    }
  }
  function close() {
    if (busy) return;
    if (preview && !done) void cancelEpub(token.current, preview);
    setPreview(undefined);
    setError('');
    setDone(false);
    token.current = '';
  }
  async function confirm() {
    if (!preview || busy || picking.current) return;
    picking.current = true;
    setBusy('Đang lưu truyện…');
    try {
      await confirmEpub(token.current, preview);
      if (alive.current) setDone(true);
    } catch (err) {
      if (alive.current)
        setError(err instanceof Error ? err.message : 'Không thể lưu truyện.');
    } finally {
      picking.current = false;
      if (alive.current) setBusy('');
    }
  }
  const heading =
    busy ||
    (error
      ? 'Chưa thể nhập EPUB'
      : done
      ? 'Đã thêm vào Tủ Truyện'
      : preview
      ? labels[preview.action]
      : '');
  const warn = !!error || (replacing && !done && !busy);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Import EPUB"
        onPress={pick}
        style={styles.profileMenuItem}>
        <AppIcon name="upload" color="#1b6f96" size={23} />
        <View style={styles.profileHeaderText}>
          <Text style={styles.profileMenuTitle}>Import EPUB</Text>
          <Text style={styles.profileMenuDesc}>
            Chọn tệp truyện từ thiết bị
          </Text>
        </View>
        <AppIcon name="chevron" size={20} />
      </Pressable>
      <Modal
        transparent
        visible={!!heading}
        animationType="fade"
        onRequestClose={close}>
        <View style={s.shade}>
          <View style={s.card}>
            <ScrollView contentContainerStyle={s.body}>
              <View style={[s.icon, warn && s.warn]}>
                {busy ? (
                  <ActivityIndicator size="large" color="#15779f" />
                ) : (
                  <AppIcon
                    name={error ? 'close' : done ? 'check' : 'book'}
                    size={27}
                    color={warn ? '#a73728' : '#15779f'}
                  />
                )}
              </View>
              <Text style={s.heading}>{heading}</Text>
              {error ? (
                <Text style={s.note}>{error}</Text>
              ) : preview && !busy ? (
                <>
                  <Text style={s.title}>{preview.title}</Text>
                  {!!preview.author && (
                    <Text style={s.author}>{preview.author}</Text>
                  )}
                  {!done && (
                    <View style={s.numbers}>
                      <View style={s.stat}>
                        <Text style={s.number}>{preview.existing}</Text>
                        <Text style={s.caption}>Chương trong kho</Text>
                      </View>
                      <View style={s.bar} />
                      <View style={s.stat}>
                        <Text style={s.number}>{preview.count}</Text>
                        <Text style={s.caption}>Chương EPUB</Text>
                      </View>
                    </View>
                  )}
                  <Text style={[s.note, warn && s.warnText]}>
                    {done
                      ? 'Bạn có thể mở truyện trong mục Đánh dấu.'
                      : describe(preview)}
                  </Text>
                </>
              ) : null}
              {!busy && (
                <View style={s.actions}>
                  {(!error || Platform.OS === 'android') && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={close}
                      style={s.cancel}>
                      <Text style={s.cancelText}>
                        {done || error ? 'Đóng' : 'Hủy'}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      s.confirm,
                      replacing && !done && !error && s.replace,
                    ]}
                    onPress={
                      error
                        ? () => {
                            close();
                            if (Platform.OS === 'android') void pick();
                          }
                        : done
                        ? () => {
                            close();
                            openLibrary();
                          }
                        : confirm
                    }>
                    <Text style={s.confirmText}>
                      {error
                        ? Platform.OS === 'android'
                          ? 'Chọn lại tệp'
                          : 'Đóng'
                        : done
                        ? 'Mở Tủ Truyện'
                        : replacing
                        ? 'Xác nhận thay'
                        : preview?.action === 'keep'
                        ? 'Thêm vào tủ'
                        : 'Xác nhận'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  shade: {
    flex: 1,
    backgroundColor: 'rgba(11,28,46,0.50)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 395,
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderRadius: 24,
    overflow: 'hidden',
  },
  body: {padding: 23, alignItems: 'center'},
  icon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#e4f4fa',
    alignItems: 'center',
    justifyContent: 'center',
  },
  warn: {backgroundColor: '#ffebe6'},
  warnText: {color: '#973224'},
  heading: {
    fontSize: 20,
    fontWeight: '700',
    color: '#152f43',
    marginTop: 13,
    textAlign: 'center',
  },
  title: {
    color: '#215270',
    fontSize: 17,
    fontWeight: '600',
    marginTop: 14,
    textAlign: 'center',
  },
  author: {fontSize: 14, marginTop: 3, color: '#637181'},
  numbers: {
    marginTop: 18,
    paddingVertical: 14,
    backgroundColor: '#f1f7fa',
    borderRadius: 15,
    flexDirection: 'row',
    alignSelf: 'stretch',
  },
  stat: {flex: 1, alignItems: 'center', paddingHorizontal: 4},
  bar: {width: 1, backgroundColor: '#d7e6ed'},
  number: {color: '#0f6484', fontSize: 22, fontWeight: '700'},
  caption: {fontSize: 12, marginTop: 2, color: '#466577', textAlign: 'center'},
  note: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475b6b',
    marginTop: 15,
    textAlign: 'center',
  },
  actions: {flexDirection: 'row', alignSelf: 'stretch', marginTop: 22, gap: 12},
  cancel: {
    paddingHorizontal: 19,
    paddingVertical: 14,
    borderRadius: 13,
    backgroundColor: '#eef3f6',
    justifyContent: 'center',
  },
  cancelText: {fontWeight: '600', color: '#466071', fontSize: 15},
  confirm: {
    flex: 1,
    padding: 14,
    borderRadius: 13,
    backgroundColor: '#126e95',
    justifyContent: 'center',
  },
  confirmText: {
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    fontSize: 15,
  },
  replace: {backgroundColor: '#ae392d'},
});
