import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {getChapter, getChapters} from '../services/api';
import {
  createSpeechSegments,
  nearestSpeechOffset,
  percentFromTextOffset,
  speechSegmentForOffset,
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
  getTtsProgress,
  saveSettings,
  saveTtsProgress,
} from '../services/storage';
import {
  tts,
  type CitVoice,
  type TtsState,
  type NarrationChapter,
} from '../services/tts';
import type {Book, Chapter, ReaderSettings, Screen} from '../types';
import {AppIcon, coverSource} from './common';
import {ChapterDrawer} from './ChapterDrawer';
import {LoadingState} from './LoadingState';
import {saveReadingProgress} from '../services/readingSync';
import {styles} from './styles';
import {useNavigation, useScreenBack} from '../services/NavigationContext';

const TTS_VOICE_KEY = 'novelfever.citVoice';

export function TtsScreen({
  bookId,
  chapterId: initialChapterId,
  backScreen,
  startPlaying = false,
  startTextOffset,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
  backScreen?: Screen;
  startPlaying?: boolean;
  startTextOffset?: number;
}) {
  const {replace, returnToReader} = useNavigation();
  const [chapterId, setActiveChapterId] = useState(initialChapterId);
  const [book, setBook] = useState<Book>();
  const [chapter, setChapter] = useState<Chapter>();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [content, setContent] = useState('');
  const [settings, setSettings] = useState<ReaderSettings>(defaultSettings);
  const [state, setState] = useState<TtsState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [textOffset, setTextOffset] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [recoveries, setRecoveries] = useState<Record<string, number>>({});
  const recoveryAttempt = Math.max(0, ...Object.values(recoveries));
  const [loading, setLoading] = useState(true);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [voiceId, setVoiceId] = useState(tts.voiceId);
  const [voices, setVoices] = useState<CitVoice[]>([]);
  const [voicesLoading, setVoicesLoading] = useState(false);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [batteryOptimized, setBatteryOptimized] = useState(false);
  const [progressWidth, setProgressWidth] = useState(0);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [sleepInputOpen, setSleepInputOpen] = useState(false);
  const [sleepDraft, setSleepDraft] = useState('15');
  const autoplayedRef = useRef<string | null>(null);
  const activeSegmentEndRef = useRef(0);
  const activeSegmentStartRef = useRef(0);
  const transitioningRef = useRef(false);
  const persistPositionRef = useRef<() => Promise<void>>();
  const [playPending, setPlayPending] = useState(false);
  const playPendingRef = useRef(false);
  const sleepPauseRef = useRef<() => Promise<void>>();
  const drawerSelectRef = useRef<(item: Chapter) => void>();
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const selectDrawerChapter = useCallback(
    (item: Chapter) => drawerSelectRef.current?.(item),
    [],
  );

  useEffect(() => {
    setActiveChapterId(initialChapterId);
    return () => {
      tts.stop().catch(() => undefined);
    };
  }, [bookId, initialChapterId]);

  const currentIndex = Math.max(
    0,
    chapters.findIndex(item => item.id === chapterId),
  );
  const speechContent = useMemo(
    () => content.replace(/\s+/g, ' ').trim(),
    [content],
  );
  const speechSegments = useMemo(
    () => createSpeechSegments(speechContent, 300),
    [speechContent],
  );
  const progress = percentFromTextOffset(speechContent, textOffset);
  const currentSpeechSegment = useMemo(
    () => speechSegmentForOffset(speechSegments, textOffset),
    [speechSegments, textOffset],
  );

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const queuedChapter = tts.getNarrationChapter(chapterId);
    if (queuedChapter) {
      setContent(queuedChapter.content);
      setChapter(
        chapters.find(item => item.id === chapterId) || {
          id: chapterId,
          bookId,
          title: queuedChapter.title || '',
          index: 1,
        },
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    setChaptersLoading(true);
    setMessage('');
    setElapsed(0);
    setState('idle');
    Promise.all([
      getSettings(),
      AsyncStorage.getItem(TTS_VOICE_KEY),
      getOfflineBooks(),
      getTtsProgress(bookId, chapterId),
      getOfflineChapter(chapterId).then(async offline => {
        if (offline?.content) {
          return offline;
        }
        const token = await getAuthToken();
        return tts.retryChapter(
          () => getChapter(bookId, chapterId, token || undefined),
          controller.signal,
        );
      }),
    ])
      .then(
        ([
          savedSettings,
          savedVoice,
          offlineBooks,
          savedTtsProgress,
          chapterValue,
        ]) => {
          if (!alive) {
            return;
          }
          setSettings(savedSettings);
          setVoiceId(savedVoice || '');
          tts.setVoice(savedVoice || '');
          setBook(offlineBooks.find(item => item.id === bookId));
          setChapter(chapterValue);
          setContent(chapterValue.content || '');
          const nextContent = (chapterValue.content || '')
            .replace(/\s+/g, ' ')
            .trim();
          const nextOffset =
            startTextOffset !== undefined
              ? nearestSpeechOffset(nextContent, startTextOffset)
              : savedTtsProgress?.chapterId === chapterId
              ? nearestSpeechOffset(nextContent, savedTtsProgress.textOffset)
              : 0;
          setTextOffset(nextOffset);
          setElapsed(savedTtsProgress?.elapsed || 0);
          if (!chapterValue.content?.trim()) {
            setMessage('Chương này chưa có nội dung để nghe.');
          }
          setChapters(previous =>
            previous.length ? previous : [chapterValue],
          );
          tts.setRate(savedSettings.ttsRate);
          tts.setPitch(savedSettings.ttsPitch);
          setLoading(false);
        },
      )
      .catch(err => {
        if (!alive) {
          return;
        }
        console.error('Error loading chapter content in TTS Screen:', err);
        setMessage(
          err instanceof Error ? err.message : 'Không tải được nội dung nghe.',
        );
        setLoading(false);
      });

    getOfflineChapters(bookId)
      .then(offlineChapters => {
        if (offlineChapters.length > 0) {
          return offlineChapters;
        }
        return getChapters(bookId);
      })
      .then(value => {
        if (alive && value.length > 0) {
          setChapters([...value].sort((a, b) => a.index - b.index));
        }
        if (alive) {
          setChaptersLoading(false);
        }
      })
      .catch(err => {
        console.error('Error loading TTS chapter list:', err);
        if (alive) {
          setChaptersLoading(false);
        }
      });

    return () => {
      alive = false;
      controller.abort();
    };
    // The chapter list is retained during native queue chapter transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, chapterId, startTextOffset]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    tts
      .isBatteryOptimizationDisabled()
      .then(disabled => setBatteryOptimized(!disabled))
      .catch(() => setBatteryOptimized(true));
  }, [settingsOpen]);

  function persistTtsPosition(nextOffset = textOffset, nextElapsed = elapsed) {
    return saveTtsProgress({
      bookId,
      chapterId,
      textOffset: Math.max(0, Math.min(speechContent.length, nextOffset)),
      elapsed: nextElapsed,
      updatedAt: new Date().toISOString(),
    });
  }

  async function persistReadingFromTts(nextOffset = textOffset) {
    const previous = await getProgress(bookId);
    const scrollPercent = percentFromTextOffset(speechContent, nextOffset);
    await saveReadingProgress({
      bookId,
      chapterId,
      chapterIndex: chapter?.index || currentIndex + 1,
      chapterTitle: chapter?.title,
      scrollOffset:
        previous?.chapterId === chapterId ? previous.scrollOffset : 0,
      scrollPercent,
      updatedAt: new Date().toISOString(),
    });
  }
  persistPositionRef.current = async () => {
    await persistTtsPosition();
    await persistReadingFromTts();
  };

  useEffect(() => {
    let alive = true;
    let checking = false;
    let lastPosition = 0;
    let lastSegment = '';
    const applyStatus = (status: Awaited<ReturnType<typeof tts.getStatus>>) => {
      if (!alive) {
        return;
      }
      setPlayPending(status.state === 'loading' || transitioningRef.current);
      if (status.chapterId) {
        const segmentKey = `${status.chapterId}:${status.segmentStart}`;
        if (segmentKey !== lastSegment) {
          lastPosition = 0;
          lastSegment = segmentKey;
        }
        activeSegmentStartRef.current = status.segmentStart || 0;
        activeSegmentEndRef.current = status.segmentEnd || 0;
        if (status.chapterId !== chapterId) {
          const queued = tts.getNarrationChapter(status.chapterId);
          if (queued) {
            setActiveChapterId(status.chapterId);
            setContent(queued.content);
            setElapsed(0);
            lastPosition = 0;
          }
        }
      }
      if (status.state === 'playing' || status.state === 'paused') {
        setState(status.state);
        if (status.durationMs > 0) {
          const ratio = Math.min(0.999, status.positionMs / status.durationMs);
          setTextOffset(
            activeSegmentStartRef.current +
              Math.floor(
                (activeSegmentEndRef.current - activeSegmentStartRef.current) *
                  ratio,
              ),
          );
          if (status.positionMs >= lastPosition) {
            setElapsed(
              value => value + (status.positionMs - lastPosition) / 1000,
            );
          }
          lastPosition = status.positionMs;
        }
      } else if (status.state === 'completed' && !transitioningRef.current) {
        setTextOffset(activeSegmentEndRef.current);
        setState('idle');
        void persistPositionRef.current?.();
      } else if (status.state === 'error') {
        setState('idle');
        setRecoveries({});
        setMessage(
          status.errorMessage ||
            'Không phát được âm thanh CIT. Hãy nhấn nghe lại.',
        );
      } else if (status.state === 'idle' && !transitioningRef.current) {
        setState('idle');
      }
    };
    const subscription = tts.subscribe(applyStatus);
    const errors = tts.subscribeGenerationErrors(error => {
      if (alive)
        setMessage(error.message || 'Không tạo được đoạn nghe tiếp theo.');
    });
    const recovery = tts.subscribeRecovery(status => {
      if (alive)
        setRecoveries(previous =>
          status.stage === 'all'
            ? {}
            : {...previous, [status.stage]: status.attempt},
        );
    });
    const timer = setInterval(async () => {
      if (checking) {
        return;
      }
      checking = true;
      try {
        applyStatus(await tts.getStatus());
      } catch (err) {
        console.warn('Cannot read audio status:', err);
      } finally {
        checking = false;
      }
    }, 400);
    return () => {
      alive = false;
      subscription.remove();
      errors.remove();
      recovery.remove();
      clearInterval(timer);
    };
  }, [chapterId]);

  useEffect(() => {
    if (state !== 'playing') {
      return;
    }
    const save = () =>
      persistPositionRef
        .current?.()
        .catch(err => console.error('Error saving TTS progress:', err));
    const timer = setInterval(save, 3000);
    return () => {
      clearInterval(timer);
      void save();
    };
  }, [bookId, chapterId, state]);

  const sleepTimerActive = sleepLeft > 0;
  useEffect(() => {
    if (!sleepTimerActive) {
      return;
    }
    const timer = setInterval(() => {
      setSleepLeft(value => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepTimerActive]);

  useEffect(() => {
    if (sleepMinutes <= 0 || sleepLeft !== 0) {
      return;
    }
    sleepPauseRef.current?.().catch(err => {
      console.error('Error pausing TTS after sleep timer:', err);
    });
  }, [sleepLeft, sleepMinutes]);

  async function playFrom(nextOffset = textOffset) {
    if (transitioningRef.current) {
      return;
    }
    const offset = Math.max(0, Math.min(speechContent.length, nextOffset));
    const segment = speechSegmentForOffset(speechSegments, offset);
    if (!segment) {
      throw new Error('Chương này chưa có nội dung để nghe.');
    }
    transitioningRef.current = true;
    setPlayPending(true);
    activeSegmentStartRef.current = segment.start;
    activeSegmentEndRef.current = segment.end;
    try {
      setTextOffset(segment.start);
      await persistTtsPosition(segment.start, elapsed);
      const narrationBook = book;
      let chapterList = chapters;
      const started = await tts.startNarration(
        {
          chapterId,
          content: speechContent,
          title: chapter?.title || 'Đang đọc truyện',
          subtitle: book?.title || 'Mặc Thư Các',
          coverUrl: book?.coverUrl,
        },
        async currentChapterId => {
          if (chapterList.length <= 1) chapterList = await getChapters(bookId);
          const index = chapterList.findIndex(
            item => item.id === currentChapterId,
          );
          const next = index >= 0 ? chapterList[index + 1] : undefined;
          if (!next) return undefined;
          const offline = await getOfflineChapter(next.id);
          const full = offline?.content
            ? offline
            : await getChapter(
                bookId,
                next.id,
                (await getAuthToken()) || undefined,
              );
          if (!full.content?.trim())
            throw new Error('Chương tiếp theo chưa có nội dung nghe.');
          return {
            chapterId: next.id,
            content: full.content,
            title: full.title,
            subtitle: narrationBook?.title,
            coverUrl: narrationBook?.coverUrl,
          } satisfies NarrationChapter;
        },
        segment.start,
      );
      if (!started) {
        return;
      }
      if (tts.state === 'playing') {
        setState('playing');
      }
    } finally {
      transitioningRef.current = false;
      setPlayPending(false);
    }
  }

  useEffect(() => {
    if (!startPlaying || loading || !content.trim()) {
      return;
    }
    if (tts.getNarrationChapter(chapterId)) return;
    if (autoplayedRef.current === chapterId) {
      return;
    }
    autoplayedRef.current = chapterId;
    playFrom(textOffset).catch(err => {
      console.warn('Cannot autoplay next TTS chapter:', err);
      setState('idle');
      setMessage(
        err instanceof Error ? err.message : 'Không tự phát được chương tiếp.',
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, loading, startPlaying, chapterId]);

  async function update(next: ReaderSettings) {
    setSettings(next);
    tts.setRate(next.ttsRate);
    tts.setPitch(next.ttsPitch);
    await saveSettings(next);
  }

  async function updateVoice(next: string) {
    await tts.stop();
    setState('idle');
    setVoiceId(next);
    tts.setVoice(next);
    await AsyncStorage.setItem(TTS_VOICE_KEY, next);
  }

  useEffect(() => {
    if (!settingsOpen) {
      return;
    }
    let alive = true;
    setVoicesLoading(true);
    tts
      .getVoices()
      .then(list => {
        if (alive) {
          setVoices(list);
        }
      })
      .catch(err => {
        if (alive) {
          setMessage(err.message);
        }
      })
      .finally(() => {
        if (alive) {
          setVoicesLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [settingsOpen]);

  async function openBackgroundPlaybackSettings() {
    try {
      await tts.openBackgroundPlaybackSettings();
      setMessage(
        'Hãy chọn Không tối ưu pin/Không giới hạn và cho phép chạy nền để nghe khi tắt màn hình.',
      );
    } catch (err) {
      console.warn('Cannot open background playback settings:', err);
      setMessage('Không mở được cài đặt pin trên máy này.');
    }
  }

  async function togglePlay() {
    if (playPendingRef.current) {
      return;
    }
    playPendingRef.current = true;
    setPlayPending(true);
    try {
      setMessage('');
      if (state === 'playing') {
        await persistTtsPosition();
        await tts.pause();
        setState('paused');
        return;
      }
      if (state === 'paused' && (await tts.resume())) {
        setState('playing');
        return;
      }
      await playFrom(textOffset);
    } catch (err) {
      console.warn('Cannot play TTS:', err);
      setState('idle');
      setMessage(
        err instanceof Error
          ? err.message
          : 'Không phát được giọng đọc trên máy này.',
      );
    } finally {
      playPendingRef.current = false;
      setPlayPending(false);
    }
  }

  async function pauseForSleep() {
    try {
      await tts.pause();
      await persistTtsPosition();
      setState(value => (value === 'playing' ? 'paused' : value));
      setSleepMinutes(0);
      setMessage('Đã đến giờ hẹn, truyện đã tạm dừng.');
    } catch (err) {
      console.error('Error pausing TTS:', err);
    }
  }
  sleepPauseRef.current = pauseForSleep;

  function openChapter(nextChapter?: Chapter, autoplay = false) {
    if (!nextChapter) {
      return;
    }
    setDrawerOpen(false);
    if (nextChapter.id === chapterId) {
      return;
    }
    persistTtsPosition().catch(() => undefined);
    tts.stop().catch(() => undefined);
    setElapsed(0);
    setState('idle');
    replace({
      name: 'tts',
      bookId,
      chapterId: nextChapter.id,
      startPlaying: autoplay,
      backScreen,
    });
  }
  drawerSelectRef.current = item => openChapter(item, state === 'playing');

  async function seekTo(locationX: number) {
    if (transitioningRef.current) {
      return;
    }
    if (!progressWidth) {
      return;
    }
    const nextProgress = Math.max(0, Math.min(1, locationX / progressWidth));
    const nextOffset = textOffsetFromPercent(speechContent, nextProgress);
    setTextOffset(nextOffset);
    if (state === 'paused') {
      await tts.stop();
      setState('idle');
    } else if (state === 'playing') {
      try {
        await tts.stop();
        await playFrom(nextOffset);
      } catch (err) {
        console.warn('Cannot seek TTS:', err);
        setMessage(
          err instanceof Error ? err.message : 'Không tua được đoạn nghe.',
        );
      }
    }
  }

  function openSleepTimer() {
    setSleepDraft(sleepMinutes > 0 ? String(sleepMinutes) : '15');
    setSleepInputOpen(true);
  }

  function confirmSleepTimer() {
    const minutes = Math.max(0, Math.min(999, Number(sleepDraft) || 0));
    setSleepInputOpen(false);
    setSleepMinutes(minutes);
    setSleepLeft(minutes * 60);
    setMessage(minutes ? `Sẽ tạm dừng sau ${minutes} phút.` : '');
  }

  function cancelSleepTimer() {
    setSleepInputOpen(false);
    setSleepMinutes(0);
    setSleepLeft(0);
    setMessage('');
  }

  function formatSleepLeft() {
    const minutes = Math.floor(sleepLeft / 60);
    const seconds = sleepLeft % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  function backToReader() {
    void Promise.all([persistTtsPosition(), persistReadingFromTts()]).catch(
      error => console.error('Error saving listening position:', error),
    );
    returnToReader({
      name: 'reader',
      bookId,
      chapterId,
      startScrollPercent: progress,
      backScreen:
        backScreen?.name === 'reader' ? backScreen.backScreen : backScreen,
    });
  }
  useScreenBack(() => {
    backToReader();
    return true;
  });

  return (
    <SafeAreaView style={styles.ttsSafe}>
      <View style={styles.ttsTop}>
        <Pressable
          style={styles.ttsBackButton}
          accessibilityRole="button"
          accessibilityLabel="Quay lại đọc truyện"
          onPress={() => {
            backToReader();
          }}>
          <AppIcon name="back" color="#1e293b" />
        </Pressable>
        <Text style={styles.ttsHeaderTitle} numberOfLines={1}>
          {book?.title || chapter?.title || 'Nghe truyện'}
        </Text>
        <View style={styles.ttsHeaderSpacer} />
      </View>

      <View style={styles.ttsActionRow}>
        <Pressable
          style={styles.ttsTopAction}
          onPress={() => setDrawerOpen(true)}>
          <AppIcon name="chapters" color="#1e293b" />
          <Text style={styles.ttsTopText}>D.S Chương</Text>
        </Pressable>
        <Pressable
          style={styles.ttsTopAction}
          onPress={() => setSettingsOpen(true)}>
          <AppIcon name="settings" color="#1e293b" />
          <Text style={styles.ttsTopText}>Cài đặt</Text>
        </Pressable>
        <View style={styles.ttsTopAction}>
          <AppIcon name="help" color="#1e293b" />
          <Text style={styles.ttsTopText}>Hướng dẫn</Text>
        </View>
      </View>

      <View style={styles.ttsBody}>
        <Text style={styles.ttsChapterTitle} numberOfLines={2}>
          {chapter?.title || 'Đang tải chương'}
        </Text>
        <Image source={coverSource(book)} style={styles.ttsCover} />

        <View style={styles.ttsTransport}>
          <Pressable
            style={[
              styles.ttsSkipButton,
              currentIndex <= 0 && styles.ttsControlDisabled,
            ]}
            disabled={currentIndex <= 0}
            accessibilityRole="button"
            accessibilityLabel="Chương trước"
            onPress={() => openChapter(chapters[currentIndex - 1])}>
            <AppIcon
              name="prev"
              size={30}
              color={currentIndex <= 0 ? '#cbd5e1' : '#1e293b'}
            />
          </Pressable>
          <Pressable
            style={[
              styles.ttsPlayButton,
              (loading || !content.trim()) && styles.ttsControlDisabled,
            ]}
            disabled={loading || playPending || !content.trim()}
            accessibilityRole="button"
            accessibilityLabel={
              state === 'playing' ? 'Tạm dừng' : 'Phát truyện'
            }
            accessibilityState={{
              busy: playPending,
              disabled: loading || playPending || !content.trim(),
            }}
            onPress={togglePlay}>
            {playPending ? (
              <ActivityIndicator size="large" color="#fff" />
            ) : (
              <AppIcon
                name={state === 'playing' ? 'pause' : 'play'}
                size={40}
                color="#fff"
              />
            )}
          </Pressable>
          <Pressable
            style={[
              styles.ttsSkipButton,
              currentIndex >= chapters.length - 1 && styles.ttsControlDisabled,
            ]}
            disabled={currentIndex >= chapters.length - 1}
            accessibilityRole="button"
            accessibilityLabel="Chương sau"
            onPress={() => openChapter(chapters[currentIndex + 1])}>
            <AppIcon
              name="next"
              size={30}
              color={
                currentIndex >= chapters.length - 1 ? '#cbd5e1' : '#1e293b'
              }
            />
          </Pressable>
        </View>

        <View style={styles.ttsProgressBlock}>
          <Text style={styles.ttsPercent}>{Math.round(progress * 100)}%</Text>
          <View
            style={styles.ttsProgressTrack}
            onLayout={event => setProgressWidth(event.nativeEvent.layout.width)}
            onStartShouldSetResponder={() => true}
            onResponderGrant={event => seekTo(event.nativeEvent.locationX)}
            onResponderMove={event => seekTo(event.nativeEvent.locationX)}>
            <View
              style={[
                styles.ttsProgressFill,
                {width: `${Math.max(1, progress * 100)}%`},
              ]}
            />
          </View>
        </View>

        <ScrollView
          key={`${chapterId}:${currentSpeechSegment?.start ?? 0}`}
          style={styles.ttsPassage}
          showsVerticalScrollIndicator={false}>
          <Text style={styles.ttsPassageText}>
            {loading
              ? 'Đang tải nội dung nghe...'
              : currentSpeechSegment?.text ||
                'Chương này chưa có nội dung để nghe.'}
          </Text>
        </ScrollView>
        {message ? <Text style={styles.ttsMessage}>{message}</Text> : null}
        {recoveryAttempt > 0 ? (
          <Text style={styles.ttsMessage}>
            {recoveryAttempt > 5 ? 'Đang chờ kết nối tới PC…' : `Mất kết nối, đang thử lại ${recoveryAttempt}/5…`}
          </Text>
        ) : null}

        <Pressable style={styles.ttsSleepButton} onPress={openSleepTimer}>
          <AppIcon name="timer" size={24} color="#1e293b" />
          <Text style={styles.ttsSleepText}>
            {sleepMinutes ? `Tạm dừng sau ${formatSleepLeft()}` : 'Hẹn Giờ Tắt'}
          </Text>
        </Pressable>
        {loading ? (
          <LoadingState overlay label="Đang tải nội dung nghe..." />
        ) : null}
      </View>

      {drawerOpen ? (
        <ChapterDrawer
          chapters={chapters}
          chapterId={chapterId}
          loading={chaptersLoading}
          onClose={closeDrawer}
          onSelect={selectDrawerChapter}
        />
      ) : null}
      {settingsOpen ? (
        <Modal
          transparent
          visible
          animationType="fade"
          onRequestClose={() => {
            if (voicePickerOpen) {
              setVoicePickerOpen(false);
            } else {
              setSettingsOpen(false);
            }
          }}>
          <View style={styles.ttsOverlay}>
            <Pressable
              style={styles.ttsOverlayDim}
              onPress={() => {
                setVoicePickerOpen(false);
                setSettingsOpen(false);
              }}
            />
            <View style={styles.ttsSettingsSheet}>
              <Text style={styles.ttsSheetTitle}>Cài đặt</Text>
              <Text style={styles.ttsSourceText}>Dev by Viết Công💗.</Text>
              <Pressable
                accessibilityRole="combobox"
                accessibilityLabel="Chọn giọng đọc"
                accessibilityState={{
                  expanded: voicePickerOpen,
                  disabled: voicesLoading || !voices.length,
                }}
                disabled={voicesLoading || !voices.length}
                style={styles.ttsVoiceCombo}
                onPress={() => setVoicePickerOpen(value => !value)}>
                <Text style={styles.ttsVoiceValue} numberOfLines={1}>
                  {voices.find(item => item.id === voiceId)?.name ||
                    voiceId ||
                    voices[0]?.name ||
                    (voicesLoading
                      ? 'Đang tải giọng đọc...'
                      : 'Chưa có giọng đọc')}
                </Text>
                {voicesLoading ? (
                  <ActivityIndicator size="small" />
                ) : (
                  <AppIcon name="chevronDown" size={20} color="#64748b" />
                )}
              </Pressable>
              {voicePickerOpen ? (
                <FlatList
                  style={styles.ttsVoiceDropdown}
                  data={voices}
                  keyExtractor={item => item.id}
                  showsVerticalScrollIndicator={false}
                  renderItem={({item, index}) => (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{
                        checked:
                          item.id === voiceId || (!voiceId && index === 0),
                      }}
                      style={[
                        styles.ttsVoiceOption,
                        (item.id === voiceId || (!voiceId && index === 0)) &&
                          styles.ttsSourceOptionActive,
                      ]}
                      onPress={() => {
                        setVoicePickerOpen(false);
                        updateVoice(item.id).catch(err =>
                          setMessage(err.message),
                        );
                      }}>
                      <Text style={styles.ttsSourceText}>{item.name}</Text>
                    </Pressable>
                  )}
                />
              ) : null}
              {Platform.OS === 'android' ? (
                <>
                  <Text style={styles.ttsSettingLabel}>Chạy nền</Text>
                  <Pressable
                    style={styles.ttsBackgroundButton}
                    onPress={openBackgroundPlaybackSettings}>
                    <Text style={styles.ttsBackgroundButtonText}>
                      {batteryOptimized
                        ? 'Mở cài đặt pin để cho phép chạy nền'
                        : 'Đã tắt tối ưu pin cho app'}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              <Text style={styles.ttsSettingLabel}>
                Tốc độ {(settings.ttsRate * 2).toFixed(1)}x
              </Text>
              <View style={styles.ttsAdjustRow}>
                <Pressable
                  style={styles.ttsAdjustButton}
                  onPress={() =>
                    update({
                      ...settings,
                      ttsRate: Math.max(
                        0.1,
                        Number((settings.ttsRate - 0.05).toFixed(2)),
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
                        width: `${Math.min(
                          100,
                          (settings.ttsRate / 1.5) * 100,
                        )}%`,
                      },
                    ]}
                  />
                </View>
                <Pressable
                  style={styles.ttsAdjustButton}
                  onPress={() =>
                    update({
                      ...settings,
                      ttsRate: Math.min(
                        1.5,
                        Number((settings.ttsRate + 0.05).toFixed(2)),
                      ),
                    })
                  }>
                  <AppIcon name="plus" size={20} color="#1e293b" />
                </Pressable>
              </View>
              <Text style={styles.ttsSettingLabel}>
                Tông {settings.ttsPitch.toFixed(1)}
              </Text>
              <View style={styles.ttsAdjustRow}>
                <Pressable
                  style={styles.ttsAdjustButton}
                  onPress={() =>
                    update({
                      ...settings,
                      ttsPitch: Math.max(
                        0.5,
                        Number((settings.ttsPitch - 0.1).toFixed(1)),
                      ),
                    })
                  }>
                  <AppIcon name="minus" size={20} color="#1e293b" />
                </Pressable>
                <View style={styles.ttsAdjustTrack}>
                  <View
                    style={[
                      styles.ttsAdjustFill,
                      {width: `${Math.min(100, settings.ttsPitch * 50)}%`},
                    ]}
                  />
                </View>
                <Pressable
                  style={styles.ttsAdjustButton}
                  onPress={() =>
                    update({
                      ...settings,
                      ttsPitch: Math.min(
                        2,
                        Number((settings.ttsPitch + 0.1).toFixed(1)),
                      ),
                    })
                  }>
                  <AppIcon name="plus" size={20} color="#1e293b" />
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {sleepInputOpen ? (
        <Modal
          transparent
          visible
          animationType="fade"
          onRequestClose={() => setSleepInputOpen(false)}>
          <View style={styles.ttsOverlay}>
            <Pressable
              style={styles.ttsOverlayDim}
              onPress={() => setSleepInputOpen(false)}
            />
            <View style={styles.ttsSleepSheet}>
              <Text style={styles.ttsSheetTitle}>Hẹn giờ tắt</Text>
              <Text style={styles.ttsSettingLabel}>Nhập số phút</Text>
              <TextInput
                style={styles.ttsSleepInput}
                keyboardType="number-pad"
                value={sleepDraft}
                onChangeText={value =>
                  setSleepDraft(value.replace(/[^0-9]/g, '').slice(0, 3))
                }
                placeholder="15"
                placeholderTextColor="#94a3b8"
              />
              {sleepMinutes ? (
                <Pressable
                  style={styles.ttsSleepClearButton}
                  onPress={cancelSleepTimer}>
                  <Text style={styles.ttsSleepClearText}>Hủy hẹn giờ</Text>
                </Pressable>
              ) : null}
              <View style={styles.ttsSleepActions}>
                <Pressable
                  style={styles.ttsSleepCancelButton}
                  onPress={() => setSleepInputOpen(false)}>
                  <Text style={styles.ttsSleepCancelText}>Đóng</Text>
                </Pressable>
                <Pressable
                  style={styles.ttsSleepConfirmButton}
                  onPress={confirmSleepTimer}>
                  <Text style={styles.ttsSleepConfirmText}>Đồng ý</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}
