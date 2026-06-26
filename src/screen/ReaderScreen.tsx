import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TextStyle,
  View,
} from 'react-native';
import {getBook, getChapter, getChapters, syncReading} from '../services/api';
import {
  chapterDownloadLimitPerDay,
  getChapterDownloadQuota,
  refundChapterDownloads,
  reserveChapterDownloads,
} from '../services/downloadQuota';
import {
  getAnyScreenCache,
  isScreenCacheFresh,
  patchScreenCache,
} from '../services/screenCache';
import {
  defaultSettings,
  getAuthToken,
  getOfflineBooks,
  getOfflineChapter,
  getOfflineChapters,
  getProgress,
  getSettings,
  markLibrarySyncPending,
  saveBook,
  saveChapter,
  saveChapters,
  saveProgress,
  saveSettings,
} from '../services/storage';
import {tts, type TtsState} from '../services/tts';
import type {Book, Chapter, ReaderSettings, Screen} from '../types';
import {
  AppIcon,
  READER_FONTS,
  readerFontFamily,
  readerPalette,
  SheetTool,
} from './common';
import {styles} from './styles';

type ReaderCache = {
  chapter?: Chapter;
  chapters: Chapter[];
  settings: ReaderSettings;
  scrollOffset: number;
};

export function ReaderScreen({
  bookId,
  chapterId,
  setScreen,
  startTts = false,
  backScreen,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
  startTts?: boolean;
  backScreen?: Screen;
}) {
  const cacheKey = `screen:reader:${bookId}:${chapterId}`;
  const cached = getAnyScreenCache<ReaderCache>(cacheKey);
  const [chapter, setChapter] = useState<Chapter | undefined>(cached?.chapter);
  const [chapters, setChapters] = useState<Chapter[]>(cached?.chapters || []);
  const [settings, setReaderSettings] = useState<ReaderSettings>(
    cached?.settings || defaultSettings,
  );
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'info' | 'settings'>('info');
  const [sliderWidth, setSliderWidth] = useState(0);
  const [ttsState, setTtsState] = useState<TtsState>('idle');
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadFrom, setDownloadFrom] = useState('1');
  const [downloadTo, setDownloadTo] = useState('1');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');

  async function updateSettings(next: ReaderSettings) {
    setReaderSettings(next);
    await saveSettings(next);
  }

  const handleSliderTouch = (evt: any) => {
    const touchX = evt.nativeEvent.locationX;
    if (sliderWidth > 0) {
      const pct = Math.max(0, Math.min(1, touchX / sliderWidth));
      const newSize = Math.round(14 + pct * (30 - 14));
      updateSettings({...settings, fontSize: newSize});
    }
  };
  const [loading, setLoading] = useState(!cached?.chapter?.content);
  const scrollRef = useRef<ScrollView>(null);
  const isNavigatingRef = useRef(false);
  const readerBackScreen: Screen = {
    name: 'reader',
    bookId,
    chapterId,
    backScreen,
  };

  useEffect(() => {
    let alive = true;
    isNavigatingRef.current = false;
    const cachedValueForChapter = getAnyScreenCache<ReaderCache>(cacheKey);
    setChapter(cachedValueForChapter?.chapter);
    setLoading(!cachedValueForChapter?.chapter?.content);
    if (cachedValueForChapter?.chapters?.length) {
      setChapters(cachedValueForChapter.chapters);
    }
    if (cachedValueForChapter?.settings) {
      setReaderSettings(cachedValueForChapter.settings);
    }
    scrollRef.current?.scrollTo({y: 0, animated: false});

    async function applyChapter({
      chapterValue,
      chapterList,
      settingsValue,
      token,
      bookValue,
      persistChapter,
    }: {
      chapterValue: Chapter;
      chapterList: Chapter[];
      settingsValue: ReaderSettings;
      token?: string | null;
      bookValue?: Book;
      persistChapter: boolean;
    }) {
      if (!alive) {
        return;
      }
      const sortedChapters = chapterList.sort((a, b) => a.index - b.index);
      const chapterIndex =
        chapterValue.index ||
        sortedChapters.findIndex(item => item.id === chapterId) + 1 ||
        1;
      const previousProgress = await getProgress(bookId);
      const scrollOffset =
        previousProgress?.chapterId === chapterId
          ? previousProgress.scrollOffset
          : cached?.scrollOffset || 0;

      if (bookValue) {
        await saveBook(bookValue);
      }
      if (sortedChapters.length > 0) {
        await saveChapters(sortedChapters);
      }
      if (persistChapter) {
        await saveChapter({
          ...chapterValue,
          downloadedAt: chapterValue.downloadedAt || new Date().toISOString(),
        });
      }
      await saveProgress({
        bookId,
        chapterId,
        chapterIndex,
        chapterTitle: chapterValue.title,
        scrollOffset,
        updatedAt: new Date().toISOString(),
      });

      if (token) {
        syncReading({
          bookId,
          chapterId,
          scrollOffset,
          token,
        }).catch(err => {
          console.error('Error syncing reading progress:', err);
          markLibrarySyncPending();
          return undefined;
        });
      } else {
        markLibrarySyncPending();
      }

      setReaderSettings(settingsValue);
      setChapters(sortedChapters);
      setChapter(chapterValue);
      setLoading(false);
      patchScreenCache<ReaderCache>(cacheKey, {
        chapter: chapterValue,
        chapters: sortedChapters,
        settings: settingsValue,
        scrollOffset,
      });

      if (scrollOffset > 0) {
        setTimeout(
          () => scrollRef.current?.scrollTo({y: scrollOffset, animated: false}),
          50,
        );
      }
    }

    async function loadReader() {
      try {
        const [settingsValue, offlineChapter, offlineChapterList, token] =
          await Promise.all([
            getSettings(),
            getOfflineChapter(chapterId),
            getOfflineChapters(bookId),
            getAuthToken(),
          ]);

        const cachedValue = getAnyScreenCache<ReaderCache>(cacheKey);
        const cachedChapter = cachedValue?.chapter?.content
          ? cachedValue.chapter
          : undefined;
        const localChapter = offlineChapter?.content
          ? offlineChapter
          : undefined;
        const cachedChapters = cachedValue?.chapters || [];
        const localChapterList =
          cachedChapters.length > 0 ? cachedChapters : offlineChapterList;
        const reusableChapter = cachedChapter || localChapter;

        if (reusableChapter) {
          const reusableChapterList = localChapterList.length
            ? localChapterList
            : [reusableChapter];
          await applyChapter({
            chapterValue: reusableChapter,
            chapterList: reusableChapterList,
            settingsValue,
            token,
            persistChapter: false,
          });

          if (!offlineChapterList.length && !isScreenCacheFresh(cacheKey)) {
            getChapters(bookId)
              .then(async value => {
                const sorted = value.sort((a, b) => a.index - b.index);
                await saveChapters(sorted);
                if (alive) {
                  setChapters(sorted);
                  patchScreenCache<ReaderCache>(cacheKey, {chapters: sorted});
                }
              })
              .catch(err =>
                console.error('Error loading chapters in background:', err),
              );
          }
          return;
        }

        setLoading(true);
        const [bookValue, chapterList] = await Promise.all([
          getBook(bookId).catch(async err => {
            console.error('Error loading reader book:', err);
            return (await getOfflineBooks()).find(item => item.id === bookId);
          }),
          getChapters(bookId).catch(err => {
            console.error('Error loading chapters:', err);
            return getOfflineChapters(bookId);
          }),
        ]);
        const offlineAfterList = await getOfflineChapter(chapterId);
        const chapterValue = offlineAfterList?.content
          ? offlineAfterList
          : await getChapter(bookId, chapterId, token || undefined);

        await applyChapter({
          chapterValue,
          chapterList,
          settingsValue,
          token,
          bookValue,
          persistChapter: true,
        });
      } catch (err) {
        console.error('Error loading chapter content:', err);
        if (alive) {
          setLoading(false);
        }
      }
    }

    loadReader();
    return () => {
      alive = false;
      tts.stop().catch(() => undefined);
    };
  }, [bookId, cacheKey, chapterId]);

  const currentIndex = Math.max(
    0,
    chapters.findIndex(item => item.id === chapterId),
  );
  const palette = readerPalette(settings.theme);
  const readerTextStyle = useMemo<TextStyle>(
    () => ({
      color: palette.text,
      fontSize: settings.fontSize,
      lineHeight: settings.fontSize * settings.lineHeight,
      fontFamily: readerFontFamily(settings.fontFamily),
    }),
    [palette.text, settings],
  );
  const content = chapter?.content || 'Chưa có nội dung chương.';

  const openNextChapterIfAtBottom = useCallback(
    ({
      contentOffset,
      contentSize,
      layoutMeasurement,
    }: {
      contentOffset: {y: number};
      contentSize: {height: number};
      layoutMeasurement: {height: number};
    }) => {
      const paddingToBottom = 36;
      const isScrollable = contentSize.height > layoutMeasurement.height + 4;
      const isAtBottom =
        layoutMeasurement.height + contentOffset.y >=
        contentSize.height - paddingToBottom;

      if (
        isScrollable &&
        isAtBottom &&
        !loading &&
        !isNavigatingRef.current
      ) {
        const nextChapter = chapters[currentIndex + 1];
        if (nextChapter) {
          isNavigatingRef.current = true;
          setScreen({
            name: 'reader',
            bookId,
            chapterId: nextChapter.id,
            backScreen,
          });
        }
      }
    },
    [backScreen, bookId, chapters, currentIndex, loading, setScreen],
  );

  function openDownloadDialog() {
    const from = currentIndex + 1 || 1;
    const to = Math.min(
      chapters.length || from,
      from + chapterDownloadLimitPerDay - 1,
    );
    setDownloadFrom(String(from));
    setDownloadTo(String(to));
    setDownloadStatus('');
    setDownloadOpen(true);
  }

  async function ensureChapterList() {
    if (chapters.length > 0) {
      return chapters;
    }
    const nextChapters = await getChapters(bookId);
    const sorted = nextChapters.sort((a, b) => a.index - b.index);
    await saveChapters(sorted);
    setChapters(sorted);
    patchScreenCache<ReaderCache>(cacheKey, {chapters: sorted});
    return sorted;
  }

  async function downloadChapterRange() {
    if (downloadBusy) {
      return;
    }
    const from = Math.max(1, Number(downloadFrom) || 0);
    const to = Math.max(1, Number(downloadTo) || 0);
    if (from > to) {
      setDownloadStatus('Khoảng chương chưa hợp lệ.');
      return;
    }

    setDownloadBusy(true);
    setDownloadStatus('Đang chuẩn bị tải...');
    setDownloadOpen(false);
    setPanelOpen(false);
    let reserved = 0;
    let completed = 0;
    try {
      const chapterList = await ensureChapterList();
      const selected = chapterList.slice(from - 1, to);
      if (!selected.length) {
        setDownloadStatus('Không tìm thấy chương trong khoảng này.');
        setDownloadBusy(false);
        return;
      }

      const token = await getAuthToken();
      const firstQuota = await getChapterDownloadQuota();
      let remainingToday = firstQuota.remaining;
      let deferredFrom: Chapter | undefined;
      let checked = 0;

      for (const item of selected) {
        checked += 1;
        const offline = await getOfflineChapter(item.id);
        if (offline?.content?.trim()) {
          continue;
        }

        if (remainingToday <= 0) {
          deferredFrom = item;
          break;
        }

        const quota = await reserveChapterDownloads(1);
        if (quota.allowed <= 0) {
          deferredFrom = item;
          break;
        }
        reserved += 1;
        remainingToday = quota.remaining;
        setDownloadStatus(
          `Đang tải ${completed}/${quota.limit}: ${
            item.title || `Chương ${item.index}`
          }`,
        );
        const fullChapter = await getChapter(bookId, item.id, token || undefined);
        await saveChapter({
          ...item,
          ...fullChapter,
          downloadedAt: new Date().toISOString(),
        });
        completed += 1;
        setDownloadStatus(
          `Đang tải ${completed}/${quota.limit}: ${
            item.title || `Chương ${item.index}`
          }`,
        );
      }

      if (deferredFrom) {
        setDownloadStatus(
          `Đã tải ${completed}/${chapterDownloadLimitPerDay}. Hôm nay đã đủ giới hạn, ngày mai tải tiếp từ chương ${
            deferredFrom.index || from + checked - 1
          }.`,
        );
      } else if (completed === 0) {
        setDownloadStatus('Các chương trong khoảng này đã có sẵn offline.');
      } else {
        setDownloadStatus(`Đã tải xong ${completed} chương để đọc offline.`);
      }
    } catch (err) {
      const unused = Math.max(0, reserved - completed);
      if (unused > 0) {
        await refundChapterDownloads(unused);
      }
      console.error('Error downloading chapters:', err);
      setDownloadStatus(
        err instanceof Error ? err.message : 'Tải chương thất bại.',
      );
    } finally {
      setDownloadBusy(false);
    }
  }

  const toggleTts = useCallback(async () => {
    try {
      if (ttsState === 'playing') {
        await tts.stop();
        setTtsState('idle');
        return;
      }
      tts.setRate(settings.ttsRate);
      tts.setPitch(settings.ttsPitch);
      await tts.speak(content, {
        title: chapter?.title || 'Đang đọc truyện',
        subtitle: 'Novel Fever',
      });
      setTtsState('playing');
    } catch (err) {
      console.error('Error toggling TTS:', err);
      setTtsState('idle');
    }
  }, [content, settings.ttsPitch, settings.ttsRate, ttsState]);

  useEffect(() => {
    if (startTts && chapter?.content && ttsState !== 'playing') {
      toggleTts();
    }
  }, [chapter?.content, startTts, toggleTts, ttsState]);

  return (
    <SafeAreaView style={[styles.readerSafe, {backgroundColor: palette.bg}]}>
      <View style={styles.readerTopBar}>
        <Pressable
          style={styles.readerBackBtn}
          onPress={() => setScreen(backScreen || {name: 'detail', bookId})}>
          <View style={styles.vectorArrow}>
            <View
              style={[styles.vectorArrowHead, {borderColor: palette.text}]}
            />
            <View
              style={[styles.vectorArrowStem, {backgroundColor: palette.text}]}
            />
          </View>
          <Text
            style={[styles.readerBackText, {color: palette.text}]}
            numberOfLines={1}>
            {chapter?.title || 'Chương'}
          </Text>
        </Pressable>
        <Pressable onPress={() => setPanelOpen(true)}>
          <Text style={[styles.readerGear, {color: palette.text}]}>⚙</Text>
        </Pressable>
      </View>
      {loading ? (
        <View style={{flex: 1, justifyContent: 'center', alignItems: 'center'}}>
          <ActivityIndicator size="large" color={palette.text} />
          <Text
            style={{
              marginTop: 12,
              color: palette.text,
              fontSize: 16,
              fontFamily: readerFontFamily(settings.fontFamily),
            }}>
            Đang tải nội dung chương...
          </Text>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.readerScroll}
          contentContainerStyle={styles.readerContent}
          pagingEnabled={settings.readingMode === 'paging'}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={100}
          onScroll={event => {
            const {layoutMeasurement, contentOffset, contentSize} =
              event.nativeEvent;

            saveProgress({
              bookId,
              chapterId,
              chapterIndex: chapter?.index || currentIndex + 1,
              chapterTitle: chapter?.title,
              scrollOffset: contentOffset.y,
              updatedAt: new Date().toISOString(),
            });
            patchScreenCache<ReaderCache>(cacheKey, {
              chapter,
              chapters,
              settings,
              scrollOffset: contentOffset.y,
            });
            openNextChapterIfAtBottom({
              contentOffset,
              contentSize,
              layoutMeasurement,
            });
          }}
          onScrollEndDrag={event =>
            openNextChapterIfAtBottom(event.nativeEvent)
          }
          onMomentumScrollEnd={event =>
            openNextChapterIfAtBottom(event.nativeEvent)
          }>
          <Pressable onPress={() => setPanelOpen(true)} onLongPress={() => {}}>
            <Text style={[styles.readerHeading, {color: palette.text}]}>
              {chapter?.title || 'Đang mở chương'}
            </Text>
            {content.split(/\n{2,}/).map((para, index) => (
              <Text
                key={`${index}-${para.slice(0, 8)}`}
                style={[styles.readerParagraph, readerTextStyle]}>
                {para}
              </Text>
            ))}
          </Pressable>
        </ScrollView>
      )}
      {panelOpen ? (
        <View style={styles.readerDim}>
          <Pressable
            style={styles.dimTouch}
            onPress={() => setPanelOpen(false)}
          />
          <View style={styles.readerSheet}>
            <View style={styles.sheetTabs}>
              <Pressable onPress={() => setActiveTab('info')}>
                <Text
                  style={[
                    styles.sheetTab,
                    activeTab === 'info' && styles.sheetTabActive,
                  ]}>
                  Thông tin
                </Text>
              </Pressable>
              <Pressable onPress={() => setActiveTab('settings')}>
                <Text
                  style={[
                    styles.sheetTab,
                    activeTab === 'settings' && styles.sheetTabActive,
                  ]}>
                  Cài đặt
                </Text>
              </Pressable>
              <View style={{flex: 1}} />
              <Pressable onPress={() => setPanelOpen(false)}>
                <Text style={styles.collapseIcon}>✕</Text>
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{paddingBottom: 28}}>
              {activeTab === 'info' ? (
                <>
                  <View style={styles.progressBox}>
                    <Text style={styles.progressText}>
                      {currentIndex + 1} / {chapters.length || 1}
                    </Text>
                    <View style={styles.readerProgressTrack}>
                      <View
                        style={[
                          styles.readerProgressActive,
                          {
                            width: `${
                              chapters.length
                                ? ((currentIndex + 1) / chapters.length) * 100
                                : 0
                            }%`,
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.readerProgressFill,
                          {
                            left: `${
                              chapters.length
                                ? ((currentIndex + 1) / chapters.length) * 100
                                : 0
                            }%`,
                            marginLeft: -7,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.readerTools}>
                      <SheetTool
                        label="D.S Chương"
                        icon="chapters"
                        onPress={() =>
                          setScreen({
                            name: 'contents',
                            bookId,
                            backScreen: readerBackScreen,
                          })
                        }
                      />
                      <SheetTool
                        label="Nghe"
                        icon="listen"
                        onPress={() =>
                          setScreen({name: 'tts', bookId, chapterId})
                        }
                      />
                    </View>
                  </View>
                  {[
                    ['download', 'Tải truyện'],
                    ['comment', 'Bình luận (889)'],
                    ['info', 'Thông tin truyện'],
                  ].map(([icon, label]) => (
                    <Pressable
                      key={label}
                      style={styles.sheetRow}
                      onPress={() => {
                        if (icon === 'download') {
                          openDownloadDialog();
                        } else if (icon === 'comment') {
                          setScreen({name: 'comments', bookId, chapterId});
                        } else if (icon === 'info') {
                          setScreen(backScreen || {name: 'detail', bookId});
                        }
                      }}>
                      <AppIcon
                        name={icon as Parameters<typeof AppIcon>[0]['name']}
                        size={24}
                      />
                      <Text style={styles.sheetRowText}>{label}</Text>
                    </Pressable>
                  ))}
                </>
              ) : (
                <View style={{paddingTop: 8}}>
                  <Text style={styles.settingLabel}>Cỡ chữ</Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      marginVertical: 12,
                      paddingHorizontal: 4,
                    }}>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '500',
                        color: '#64748b',
                      }}>
                      A
                    </Text>
                    <View
                      onLayout={e => setSliderWidth(e.nativeEvent.layout.width)}
                      onStartShouldSetResponder={() => true}
                      onMoveShouldSetResponder={() => true}
                      onResponderGrant={handleSliderTouch}
                      onResponderMove={handleSliderTouch}
                      style={{
                        flex: 1,
                        height: 32,
                        justifyContent: 'center',
                        marginHorizontal: 16,
                        position: 'relative',
                      }}>
                      {/* track background */}
                      <View
                        style={{
                          height: 6,
                          backgroundColor: '#e2e8f0',
                          borderRadius: 3,
                        }}
                      />
                      {/* track active */}
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          height: 6,
                          backgroundColor: '#1b6f96',
                          borderRadius: 3,
                          width: `${((settings.fontSize - 14) / 16) * 100}%`,
                        }}
                      />
                      {/* handle */}
                      <View
                        style={{
                          position: 'absolute',
                          left: `${((settings.fontSize - 14) / 16) * 100}%`,
                          marginLeft: -8,
                          width: 16,
                          height: 16,
                          borderRadius: 8,
                          backgroundColor: '#1b6f96',
                          borderWidth: 3,
                          borderColor: '#ffffff',
                          shadowColor: '#000',
                          shadowOffset: {width: 0, height: 1},
                          shadowOpacity: 0.25,
                          shadowRadius: 2,
                          elevation: 3,
                        }}
                      />
                    </View>
                    <Text
                      style={{
                        fontSize: 20,
                        fontWeight: '500',
                        color: '#64748b',
                      }}>
                      A
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: 'bold',
                        color: '#1b6f96',
                        marginLeft: 10,
                        width: 20,
                      }}>
                      {settings.fontSize}
                    </Text>
                  </View>

                  <Text style={styles.settingLabel}>Màu nền</Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 14,
                      marginVertical: 8,
                      paddingHorizontal: 4,
                    }}>
                    {(
                      ['light', 'cream', 'green', 'brown', 'dark'] as const
                    ).map(t => {
                      const pal = readerPalette(t);
                      const isSelected = settings.theme === t;
                      return (
                        <Pressable
                          key={t}
                          onPress={() =>
                            updateSettings({...settings, theme: t})
                          }
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: pal.bg,
                            borderWidth: isSelected ? 2.5 : 1,
                            borderColor: isSelected ? '#1b6f96' : '#cbd5e1',
                            justifyContent: 'center',
                            alignItems: 'center',
                            shadowColor: '#000',
                            shadowOffset: {width: 0, height: 1},
                            shadowOpacity: 0.1,
                            shadowRadius: 1.5,
                            elevation: 1,
                          }}>
                          {isSelected && (
                            <Text
                              style={{
                                color: pal.text,
                                fontSize: 13,
                                fontWeight: 'bold',
                              }}>
                              ✓
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.settingLabel}>Font chữ</Text>
                  <View style={{marginTop: 8}}>
                    {READER_FONTS.map(font => {
                      const isSelected = settings.fontFamily === font;
                      return (
                        <Pressable
                          key={font}
                          onPress={() =>
                            updateSettings({...settings, fontFamily: font})
                          }
                          style={{
                            height: 48,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderBottomWidth: 1,
                            borderBottomColor: '#f1f5f9',
                            paddingHorizontal: 8,
                            backgroundColor: isSelected
                              ? '#f8fafc'
                              : 'transparent',
                            borderRadius: 8,
                            marginVertical: 1,
                          }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: isSelected ? '700' : '500',
                              color: isSelected ? '#1b6f96' : '#334155',
                              fontFamily: readerFontFamily(font) || undefined,
                            }}>
                            {font}
                          </Text>
                          {isSelected && (
                            <Text
                              style={{
                                color: '#1b6f96',
                                fontSize: 16,
                                fontWeight: 'bold',
                              }}>
                              ✓
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      ) : null}
      {downloadOpen ? (
        <View style={styles.readerDownloadOverlay}>
          <Pressable
            style={styles.readerDownloadDim}
            onPress={() => {
              if (!downloadBusy) {
                setDownloadOpen(false);
              }
            }}
          />
          <View style={styles.readerDownloadDialog}>
            <Text style={styles.readerDownloadTitle}>Tải truyện offline</Text>
            <Text style={styles.readerDownloadHint}>
              Mỗi ngày tải tối đa {chapterDownloadLimitPerDay} chương. Nếu vượt
              giới hạn, app sẽ báo chương cần tải tiếp vào ngày mai.
            </Text>
            <View style={styles.readerDownloadInputs}>
              <View style={styles.readerDownloadInputBlock}>
                <Text style={styles.readerDownloadLabel}>Từ chương</Text>
                <TextInput
                  style={styles.readerDownloadInput}
                  keyboardType="number-pad"
                  value={downloadFrom}
                  editable={!downloadBusy}
                  onChangeText={value =>
                    setDownloadFrom(value.replace(/[^0-9]/g, '').slice(0, 5))
                  }
                />
              </View>
              <View style={styles.readerDownloadInputBlock}>
                <Text style={styles.readerDownloadLabel}>Đến chương</Text>
                <TextInput
                  style={styles.readerDownloadInput}
                  keyboardType="number-pad"
                  value={downloadTo}
                  editable={!downloadBusy}
                  onChangeText={value =>
                    setDownloadTo(value.replace(/[^0-9]/g, '').slice(0, 5))
                  }
                />
              </View>
            </View>
            {downloadStatus ? (
              <Text style={styles.readerDownloadStatus}>{downloadStatus}</Text>
            ) : null}
            <View style={styles.readerDownloadActions}>
              <Pressable
                style={styles.readerDownloadCancel}
                disabled={downloadBusy}
                onPress={() => setDownloadOpen(false)}>
                <Text style={styles.readerDownloadCancelText}>Đóng</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.readerDownloadConfirm,
                  downloadBusy && styles.readerDownloadDisabled,
                ]}
                disabled={downloadBusy}
                onPress={downloadChapterRange}>
                <Text style={styles.readerDownloadConfirmText}>
                  {downloadBusy ? 'Đang tải...' : 'Tải'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
      {!downloadOpen && downloadStatus ? (
        <View style={styles.readerDownloadToast}>
          <Text style={styles.readerDownloadToastText} numberOfLines={2}>
            {downloadStatus}
          </Text>
          {!downloadBusy ? (
            <Pressable onPress={() => setDownloadStatus('')}>
              <Text style={styles.readerDownloadToastClose}>Đóng</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
