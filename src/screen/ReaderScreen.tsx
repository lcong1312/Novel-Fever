import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TextStyle,
  View,
} from 'react-native';
import {getBook, getChapter, getChapters} from '../services/api';
import {saveReadingProgress} from '../services/readingSync';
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
  scrollOffsetToPercent,
  scrollPercentToOffset,
  textOffsetFromPercent,
} from '../services/progress';
import {
  defaultSettings,
  getAuthToken,
  getOfflineBooks,
  getOfflineChapter,
  getOfflineChapters,
  getProgress,
  getSettings,
  saveBook,
  saveChapter,
  saveChapters,
  saveSettings,
} from '../services/storage';
import {tts} from '../services/tts';
import type {
  Book,
  Chapter,
  ReaderSettings,
  ReadingProgress,
  Screen,
} from '../types';
import {
  AppIcon,
  READER_FONTS,
  readerFontFamily,
  readerPalette,
  SheetTool,
} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';

type ReaderCache = {
  chapter?: Chapter;
  chapters: Chapter[];
  settings: ReaderSettings;
  scrollOffset: number;
  scrollPercent?: number;
};

function formatReaderHeading(chapter: Chapter, fallbackIndex: number) {
  const number = chapter.index || fallbackIndex;
  const title = (chapter.title || '')
    .trim()
    .replace(/^chương\s+\d+(?:\s*[:：.\-–—]\s*|\s+|$)/i, '');
  return title ? `Chương ${number}: ${title}` : `Chương ${number}`;
}

export function ReaderScreen({
  bookId,
  chapterId,
  setScreen,
  startTts = false,
  backScreen,
  startScrollPercent,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
  startTts?: boolean;
  backScreen?: Screen;
  startScrollPercent?: number;
}) {
  const {goBack, replace} = useNavigation();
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
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadFrom, setDownloadFrom] = useState('1');
  const [downloadTo, setDownloadTo] = useState('1');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');
  const pendingRestoreRef = useRef<{
    scrollOffset: number;
    scrollPercent?: number;
  }>();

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
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<ScrollView>(null);
  const isNavigatingRef = useRef(false);
  const progressSaveTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const latestProgressRef = useRef<ReadingProgress>();
  const prefetchedChapterIdRef = useRef<string>();
  const scrollMetricsRef = useRef({contentHeight: 0, viewportHeight: 0});
  const readerBackScreen: Screen = {
    name: 'reader',
    bookId,
    chapterId,
    backScreen,
  };

  const flushProgressSave = useCallback(() => {
    if (progressSaveTimerRef.current) {
      clearTimeout(progressSaveTimerRef.current);
      progressSaveTimerRef.current = undefined;
    }
    const progress = latestProgressRef.current;
    if (progress) {
      saveReadingProgress(progress).catch(err =>
        console.error('Error saving reading progress:', err),
      );
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        flushProgressSave();
      }
    });
    return () => subscription.remove();
  }, [flushProgressSave]);

  useEffect(() => {
    let alive = true;
    latestProgressRef.current = undefined;
    isNavigatingRef.current = false;
    const cachedValueForChapter = getAnyScreenCache<ReaderCache>(cacheKey);
    setChapter(cachedValueForChapter?.chapter);
    setLoading(true);
    if (cachedValueForChapter?.chapters?.length) {
      setChapters(cachedValueForChapter.chapters);
    }
    if (cachedValueForChapter?.settings) {
      setReaderSettings(cachedValueForChapter.settings);
    }
    pendingRestoreRef.current = undefined;

    async function applyChapter({
      chapterValue,
      chapterList,
      settingsValue,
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
      // Both catalog sources are already ordered. Keep the shared array identity.
      const sortedChapters = chapterList;
      const chapterIndex =
        chapterValue.index ||
        sortedChapters.findIndex(item => item.id === chapterId) + 1 ||
        1;
      const previousProgress = await getProgress(bookId);
      if (!alive) return;
      const scrollOffset =
        previousProgress?.chapterId === chapterId
          ? previousProgress.scrollOffset
          : cachedValueForChapter?.scrollOffset || 0;
      const scrollPercent =
        startScrollPercent ??
        (previousProgress?.chapterId === chapterId
          ? previousProgress.scrollPercent
          : cachedValueForChapter?.scrollPercent);

      if (bookValue) {
        void saveBook(bookValue).catch(err =>
          console.error('Error saving book:', err),
        );
      }
      if (persistChapter && sortedChapters.length > 0) {
        void saveChapters(sortedChapters).catch(err =>
          console.error('Error saving chapter list:', err),
        );
      }
      if (persistChapter) {
        void saveChapter({
          ...chapterValue,
          downloadedAt: chapterValue.downloadedAt || new Date().toISOString(),
        }).catch(err => console.error('Error saving chapter:', err));
      }
      const initialProgress: ReadingProgress = {
        bookId,
        chapterId,
        chapterIndex,
        chapterTitle: chapterValue.title,
        scrollOffset,
        scrollPercent,
        updatedAt: new Date().toISOString(),
      };
      latestProgressRef.current = initialProgress;
      pendingRestoreRef.current = {scrollOffset, scrollPercent};
      void saveReadingProgress(initialProgress).catch(err =>
        console.error('Error saving progress:', err),
      );

      setReaderSettings(settingsValue);
      setChapters(sortedChapters);
      setChapter(chapterValue);
      setLoading(false);
      patchScreenCache<ReaderCache>(cacheKey, {
        chapter: chapterValue,
        chapters: sortedChapters,
        settings: settingsValue,
        scrollOffset,
        scrollPercent,
      });
    }

    async function loadReader() {
      try {
        const [settingsValue, offlineChapter, offlineChapterList, token] =
          await Promise.all([
            getSettings(),
            getOfflineChapter(chapterId),
            cachedValueForChapter?.chapters?.length
              ? cachedValueForChapter.chapters
              : getOfflineChapters(bookId),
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
                await saveChapters(value);
                if (alive) {
                  setChapters(value);
                  patchScreenCache<ReaderCache>(cacheKey, {chapters: value});
                }
              })
              .catch(err =>
                console.error('Error loading chapters in background:', err),
              );
          }
          return;
        }

        setLoading(true);
        const [bookValue, chapterList, chapterValue] = await Promise.all([
          getBook(bookId).catch(async err => {
            console.error('Error loading reader book:', err);
            return (await getOfflineBooks()).find(item => item.id === bookId);
          }),
          getChapters(bookId).catch(err => {
            console.error('Error loading chapters:', err);
            return getOfflineChapters(bookId);
          }),
          getChapter(bookId, chapterId, token || undefined),
        ]);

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
      flushProgressSave();
      tts.stop().catch(() => undefined);
    };
  }, [bookId, cacheKey, chapterId, flushProgressSave, startScrollPercent]);

  const currentIndex = Math.max(
    0,
    chapters.findIndex(item => item.id === chapterId),
  );
  const chapterHeading = chapter
    ? formatReaderHeading(chapter, currentIndex + 1)
    : '';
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
  const paragraphs = useMemo(() => content.split(/\n{2,}/), [content]);

  useEffect(() => {
    const nextChapter = chapters[currentIndex + 1];
    if (!nextChapter || prefetchedChapterIdRef.current === nextChapter.id) {
      return;
    }
    prefetchedChapterIdRef.current = nextChapter.id;
    const nextCacheKey = `screen:reader:${bookId}:${nextChapter.id}`;
    const cachedNext = getAnyScreenCache<ReaderCache>(nextCacheKey);
    if (cachedNext?.chapter?.content) {
      return;
    }
    getOfflineChapter(nextChapter.id)
      .then(offline => {
        if (!offline?.content?.trim()) {
          return;
        }
        patchScreenCache<ReaderCache>(nextCacheKey, {
          chapter: offline,
          chapters,
          settings,
          scrollOffset: 0,
          scrollPercent: 0,
        });
      })
      .catch(err =>
        console.error('Error preloading next offline chapter:', err),
      );
  }, [bookId, chapters, currentIndex, settings]);

  const queueProgressSave = useCallback(
    ({
      scrollOffset,
      contentHeight,
      viewportHeight,
    }: {
      scrollOffset: number;
      contentHeight: number;
      viewportHeight: number;
    }) => {
      const scrollPercent = scrollOffsetToPercent({
        scrollOffset,
        contentHeight,
        viewportHeight,
      });
      const progress: ReadingProgress = {
        bookId,
        chapterId,
        chapterIndex: chapter?.index || currentIndex + 1,
        chapterTitle: chapter?.title,
        scrollOffset,
        scrollPercent,
        updatedAt: new Date().toISOString(),
      };
      latestProgressRef.current = progress;
      patchScreenCache<ReaderCache>(cacheKey, {
        chapter,
        chapters,
        settings,
        scrollOffset,
        scrollPercent,
      });
      if (progressSaveTimerRef.current) {
        return;
      }
      progressSaveTimerRef.current = setTimeout(() => {
        progressSaveTimerRef.current = undefined;
        const latest = latestProgressRef.current;
        if (latest) {
          saveReadingProgress(latest).catch(err =>
            console.error('Error saving reading progress:', err),
          );
        }
      }, 700);
    },
    [bookId, cacheKey, chapter, chapterId, chapters, currentIndex, settings],
  );

  const restoreScrollPosition = useCallback(
    ({
      contentHeight,
      viewportHeight,
    }: {
      contentHeight: number;
      viewportHeight: number;
    }) => {
      const pending = pendingRestoreRef.current;
      if (!pending || !scrollRef.current || viewportHeight <= 0 || contentHeight <= 0) {
        return;
      }
      const offset = scrollPercentToOffset({
        scrollPercent: pending.scrollPercent,
        contentHeight,
        viewportHeight,
        fallbackOffset: pending.scrollOffset,
      });
      if (offset > 0) {
        scrollRef.current.scrollTo({y: offset, animated: false});
      } else if (!(pending.scrollPercent || pending.scrollOffset)) {
        pendingRestoreRef.current = undefined;
      }
    },
    [],
  );

  function recordScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const {layoutMeasurement, contentOffset, contentSize} =
      event.nativeEvent;

    if (layoutMeasurement.height <= 0 || contentSize.height <= layoutMeasurement.height) return;
    const pending = pendingRestoreRef.current;
    if (pending) {
      const target = scrollPercentToOffset({
        ...pending,
        fallbackOffset: pending.scrollOffset,
        contentHeight: contentSize.height,
        viewportHeight: layoutMeasurement.height,
      });
      if (Math.abs(contentOffset.y - target) > 1) return;
      pendingRestoreRef.current = undefined;
    }
    queueProgressSave({
      scrollOffset: contentOffset.y,
      contentHeight: contentSize.height,
      viewportHeight: layoutMeasurement.height,
    });
  }

  function currentTextOffset() {
    const progress = latestProgressRef.current;
    return textOffsetFromPercent(content, progress?.scrollPercent);
  }

  function openReaderChapter(nextChapter?: Chapter) {
    if (!nextChapter || isNavigatingRef.current) {
      return;
    }
    isNavigatingRef.current = true;
    flushProgressSave();
    setPanelOpen(false);
    replace({
      name: 'reader',
      bookId,
      chapterId: nextChapter.id,
      backScreen,
    });
  }

  function openTtsFromReader(autoplay = false) {
    flushProgressSave();
    setPanelOpen(false);
    setScreen({
      name: 'tts',
      bookId,
      chapterId,
      startPlaying: autoplay,
      startTextOffset: currentTextOffset(),
      backScreen: readerBackScreen,
    });
  }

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
    await saveChapters(nextChapters);
    setChapters(nextChapters);
    patchScreenCache<ReaderCache>(cacheKey, {chapters: nextChapters});
    return nextChapters;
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
        const fullChapter = await getChapter(
          bookId,
          item.id,
          token || undefined,
        );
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

  useEffect(() => {
    if (startTts && chapter?.content) {
      openTtsFromReader(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.content, startTts]);

  return (
    <SafeAreaView style={[styles.readerSafe, {backgroundColor: palette.bg}]}>
      <View style={styles.readerTopBar}>
        <Pressable
          style={styles.readerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() => {
            flushProgressSave();
            goBack(backScreen || {name: 'detail', bookId});
          }}>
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
            {chapterHeading || 'Chương'}
          </Text>
        </Pressable>
        <Pressable onPress={() => setPanelOpen(true)}>
          <AppIcon name="settings" color={palette.text} />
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
          scrollEventThrottle={32}
          onScrollBeginDrag={() => {
            pendingRestoreRef.current = undefined;
          }}
          onLayout={event => {
            scrollMetricsRef.current.viewportHeight =
              event.nativeEvent.layout.height;
            restoreScrollPosition({
              contentHeight: scrollMetricsRef.current.contentHeight,
              viewportHeight: event.nativeEvent.layout.height,
            });
          }}
          onContentSizeChange={(_width, height) => {
            scrollMetricsRef.current.contentHeight = height;
            restoreScrollPosition({
              contentHeight: height,
              viewportHeight: scrollMetricsRef.current.viewportHeight,
            });
          }}
          onScroll={recordScroll}
          onScrollEndDrag={recordScroll}
          onMomentumScrollEnd={recordScroll}>
          <Pressable onPress={() => setPanelOpen(true)} onLongPress={() => {}}>
            <Text style={[styles.readerHeading, {color: palette.text}]}>
              {chapterHeading || 'Đang mở chương'}
            </Text>
            {paragraphs.map((para, index) => (
              <Text
                key={`${index}-${para.slice(0, 8)}`}
                style={[styles.readerParagraph, readerTextStyle]}>
                {para}
              </Text>
            ))}
          </Pressable>
          <View style={styles.readerChapterNavigation}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{disabled: !chapters[currentIndex - 1]}}
              disabled={!chapters[currentIndex - 1]}
              style={[
                styles.readerChapterButton,
                {borderColor: palette.text},
                !chapters[currentIndex - 1] &&
                  styles.readerChapterButtonDisabled,
              ]}
              onPress={() => openReaderChapter(chapters[currentIndex - 1])}>
              <AppIcon name="prev" size={20} color={palette.text} />
              <Text
                style={[styles.readerChapterButtonText, {color: palette.text}]}>
                Chương Trước
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{disabled: !chapters[currentIndex + 1]}}
              disabled={!chapters[currentIndex + 1]}
              style={[
                styles.readerChapterButton,
                {borderColor: palette.text},
                !chapters[currentIndex + 1] &&
                  styles.readerChapterButtonDisabled,
              ]}
              onPress={() => openReaderChapter(chapters[currentIndex + 1])}>
              <Text
                style={[styles.readerChapterButtonText, {color: palette.text}]}>
                Chương Tiếp
              </Text>
              <AppIcon name="next" size={20} color={palette.text} />
            </Pressable>
          </View>
        </ScrollView>
      )}
      {panelOpen ? (
        <Modal
          transparent
          visible
          animationType="fade"
          onRequestClose={() => setPanelOpen(false)}>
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
                  <AppIcon name="close" color="#64748b" />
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
                          onPress={() => {
                            flushProgressSave();
                            setPanelOpen(false);
                            setScreen({
                              name: 'contents',
                              bookId,
                              backScreen: readerBackScreen,
                            });
                          }}
                        />
                        <SheetTool
                          label="Nghe"
                          icon="listen"
                          onPress={() => openTtsFromReader()}
                        />
                      </View>
                    </View>
                    <View style={styles.readerTools}>
                      <SheetTool
                        label="Chương trước"
                        icon="prev"
                        onPress={() =>
                          openReaderChapter(chapters[currentIndex - 1])
                        }
                      />
                      <SheetTool
                        label="Nghe tiếp"
                        icon="listen"
                        onPress={() => openTtsFromReader(true)}
                      />
                      <SheetTool
                        label="Chương sau"
                        icon="next"
                        onPress={() =>
                          openReaderChapter(chapters[currentIndex + 1])
                        }
                      />
                    </View>
                    {[
                      ['download', 'Tải truyện'],
                      ['comment', 'Bình luận'],
                      ['info', 'Thông tin truyện'],
                    ].map(([icon, label]) => (
                      <Pressable
                        key={label}
                        style={styles.sheetRow}
                        onPress={() => {
                          if (icon === 'download') {
                            openDownloadDialog();
                          } else if (icon === 'comment') {
                            setPanelOpen(false);
                            setScreen({name: 'comments', bookId, chapterId});
                          } else if (icon === 'info') {
                            setPanelOpen(false);
                            setScreen({
                              name: 'detail',
                              bookId,
                              backScreen: readerBackScreen,
                              initialChapterId: chapterId,
                            });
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
                        onLayout={e =>
                          setSliderWidth(e.nativeEvent.layout.width)
                        }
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

                    <Text style={styles.settingLabel}>
                      Giãn dòng {settings.lineHeight.toFixed(2)}
                    </Text>
                    <View style={styles.ttsAdjustRow}>
                      <Pressable
                        style={styles.ttsAdjustButton}
                        onPress={() =>
                          updateSettings({
                            ...settings,
                            lineHeight: Math.max(
                              1.4,
                              Number((settings.lineHeight - 0.05).toFixed(2)),
                            ),
                          })
                        }>
                        <AppIcon name="minus" size={20} color="#1e293b" />
                      </Pressable>
                      <View style={styles.ttsAdjustTrack}>
                        <View
                          style={[
                            styles.ttsAdjustFill,
                            {
                              width: `${
                                ((settings.lineHeight - 1.4) / 0.8) * 100
                              }%`,
                            },
                          ]}
                        />
                      </View>
                      <Pressable
                        style={styles.ttsAdjustButton}
                        onPress={() =>
                          updateSettings({
                            ...settings,
                            lineHeight: Math.min(
                              2.2,
                              Number((settings.lineHeight + 0.05).toFixed(2)),
                            ),
                          })
                        }>
                        <AppIcon name="plus" size={20} color="#1e293b" />
                      </Pressable>
                    </View>

                    <Text style={styles.settingLabel}>Chế độ đọc</Text>
                    <View style={styles.optionWrap}>
                      {(['scrolling', 'paging'] as const).map(readingMode => (
                        <Pressable
                          key={readingMode}
                          style={[
                            styles.optionPill,
                            settings.readingMode === readingMode &&
                              styles.optionActive,
                          ]}
                          onPress={() =>
                            updateSettings({...settings, readingMode})
                          }>
                          <Text style={styles.optionText}>
                            {readingMode === 'scrolling'
                              ? 'Cuộn dọc'
                              : 'Phân trang'}
                          </Text>
                        </Pressable>
                      ))}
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
        </Modal>
      ) : null}
      {downloadOpen ? (
        <Modal
          transparent
          visible
          animationType="fade"
          onRequestClose={() => setDownloadOpen(false)}>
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
                Mỗi ngày tải tối đa {chapterDownloadLimitPerDay} chương. Nếu
                vượt giới hạn, app sẽ báo chương cần tải tiếp vào ngày mai.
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
                <Text style={styles.readerDownloadStatus}>
                  {downloadStatus}
                </Text>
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
        </Modal>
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
