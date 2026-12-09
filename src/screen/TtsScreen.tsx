import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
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
  removeTtsProgress,
  saveProgress,
  saveSettings,
  saveTtsProgress,
} from '../services/storage';
import {tts, type TtsSource, type TtsState} from '../services/tts';
import type {Book, Chapter, ReaderSettings, Screen} from '../types';
import {coverSource} from './common';
import {styles} from './styles';

const TTS_SOURCE_KEY = 'novelfever.ttsSource';

export function TtsScreen({
  bookId,
  chapterId,
  setScreen,
  startPlaying = false,
  startTextOffset,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
  startPlaying?: boolean;
  startTextOffset?: number;
}) {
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
  const [loading, setLoading] = useState(true);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [source, setSource] = useState<TtsSource>(tts.source);
  const [batteryOptimized, setBatteryOptimized] = useState(false);
  const [progressWidth, setProgressWidth] = useState(0);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [sleepInputOpen, setSleepInputOpen] = useState(false);
  const [sleepDraft, setSleepDraft] = useState('15');
  const autoplayedRef = useRef<string | null>(null);
  const activeSegmentEndRef = useRef(0);

  const [prevChapterId, setPrevChapterId] = useState(chapterId);
  if (chapterId !== prevChapterId) {
    setPrevChapterId(chapterId);
    setLoading(true);
    setChaptersLoading(true);
    setChapter(undefined);
    setContent('');
    setElapsed(0);
    setTextOffset(0);
    setState('idle');
    setMessage('');
  }

  const currentIndex = Math.max(
    0,
    chapters.findIndex(item => item.id === chapterId),
  );
  const speechContent = useMemo(() => content.replace(/\s+/g, ' ').trim(), [
    content,
  ]);
  const speechSegments = useMemo(
    () => createSpeechSegments(speechContent),
    [speechContent],
  );
  const progress = percentFromTextOffset(speechContent, textOffset);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setChaptersLoading(true);
    setMessage('');
    setElapsed(0);
    setState('idle');
    Promise.all([
      getSettings(),
      AsyncStorage.getItem(TTS_SOURCE_KEY),
      getOfflineBooks(),
      getOfflineChapters(bookId),
      getTtsProgress(bookId, chapterId),
      getOfflineChapter(chapterId).then(async offline => {
        if (offline?.content) {
          return offline;
        }
        const token = await getAuthToken();
        return getChapter(bookId, chapterId, token || undefined);
      }),
    ])
      .then(
        ([
          savedSettings,
          savedSource,
          offlineBooks,
          offlineChapters,
          savedTtsProgress,
          chapterValue,
        ]) => {
          if (!alive) {
            return;
          }
          setSettings(savedSettings);
          const nextSource: TtsSource =
            savedSource === 'offline' ? 'offline' : 'online';
          setSource(nextSource);
          tts.setSource(nextSource);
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
          setChapters(
            offlineChapters.length
              ? offlineChapters.sort((a, b) => a.index - b.index)
              : [chapterValue],
          );
          if (offlineChapters.length > 0) {
            setChaptersLoading(false);
          }
          tts.setRate(savedSettings.ttsRate);
          tts.setPitch(savedSettings.ttsPitch);
          setLoading(false);
        },
      )
      .catch(err => {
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
          setChapters(value.sort((a, b) => a.index - b.index));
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
      tts.stop().catch(() => undefined);
    };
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
    await saveProgress({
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

  useEffect(() => {
    if (state !== 'playing') {
      return;
    }
    const timer = setInterval(() => {
      setElapsed(value => value + 1);
      setTextOffset(value => {
        const increment = Math.max(12, Math.round(settings.ttsRate * 24));
        return Math.min(speechContent.length, value + increment);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [settings.ttsRate, speechContent.length, state]);

  useEffect(() => {
    if (state !== 'playing') {
      return;
    }
    const timer = setTimeout(() => {
      persistTtsPosition().catch(err =>
        console.error('Error saving TTS progress:', err),
      );
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed, state, textOffset]);

  useEffect(() => {
    if (state !== 'playing' || !speechContent.length) {
      return;
    }
    if (activeSegmentEndRef.current && textOffset < activeSegmentEndRef.current) {
      return;
    }
    const nextSegment = speechSegmentForOffset(
      speechSegments,
      activeSegmentEndRef.current + 1,
    );
    if (nextSegment && nextSegment.end > activeSegmentEndRef.current) {
      playFrom(nextSegment.start).catch(err => {
        console.warn('Cannot autoplay next TTS segment:', err);
        setState('idle');
      });
      return;
    }
    if (textOffset >= speechContent.length) {
      const nextChapter = chapters[currentIndex + 1];
      if (nextChapter) {
        openChapter(nextChapter, true);
        return;
      }
      stop(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, currentIndex, speechContent.length, speechSegments, state, textOffset]);

  useEffect(() => {
    if (sleepLeft <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setSleepLeft(value => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepLeft]);

  useEffect(() => {
    if (sleepMinutes <= 0 || sleepLeft !== 0) {
      return;
    }
    pauseForSleep().catch(err => {
      console.error('Error pausing TTS after sleep timer:', err);
    });
  }, [sleepLeft, sleepMinutes]);

  async function playFrom(nextOffset = textOffset) {
    const offset = nearestSpeechOffset(speechContent, nextOffset);
    const segment = speechSegmentForOffset(speechSegments, offset);
    if (!segment) {
      throw new Error('Chương này chưa có nội dung để nghe.');
    }
    activeSegmentEndRef.current = segment.end;
    setTextOffset(segment.start);
    await persistTtsPosition(segment.start, elapsed);
    await tts.speak(segment.text, {
      title: chapter?.title || 'Đang đọc truyện',
      subtitle: book?.title || 'Novel Fever',
      coverUrl: book?.coverUrl,
    });
    setState('playing');
  }

  useEffect(() => {
    if (!startPlaying || loading || !content.trim()) {
      return;
    }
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
    if (state === 'playing') {
      try {
        await playFrom(textOffset);
      } catch (err) {
        console.warn('Cannot update TTS settings while playing:', err);
        setState('idle');
        setMessage(
          err instanceof Error
            ? err.message
            : 'Không áp dụng được cài đặt nghe.',
        );
      }
    }
  }

  async function updateSource(next: TtsSource) {
    setSource(next);
    tts.setSource(next);
    await AsyncStorage.setItem(TTS_SOURCE_KEY, next);
    if (state === 'playing') {
      try {
        await playFrom(textOffset);
      } catch (err) {
        console.warn('Cannot switch TTS source:', err);
        setState('idle');
        setMessage(
          err instanceof Error
            ? err.message
            : 'Không đổi được nguồn nghe trên máy này.',
        );
      }
    }
  }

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
    try {
      setMessage('');
      if (state === 'playing') {
        await persistTtsPosition();
        await tts.pause();
        setState('paused');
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
    }
  }

  async function stop(clearSaved = false) {
    try {
      await tts.stop();
      if (clearSaved) {
        await removeTtsProgress(bookId, chapterId);
      } else {
        await persistTtsPosition();
      }
      setElapsed(0);
      setTextOffset(0);
      setState('idle');
    } catch (err) {
      console.error('Error stopping TTS:', err);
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

  function openChapter(nextChapter?: Chapter, autoplay = false) {
    if (!nextChapter) {
      return;
    }
    setDrawerOpen(false);
    persistTtsPosition().catch(() => undefined);
    tts.stop().catch(() => undefined);
    setElapsed(0);
    setState('idle');
    setScreen({
      name: 'tts',
      bookId,
      chapterId: nextChapter.id,
      startPlaying: autoplay,
    });
  }

  async function seekTo(locationX: number) {
    if (!progressWidth) {
      return;
    }
    const nextProgress = Math.max(
      0,
      Math.min(1, locationX / progressWidth),
    );
    const nextOffset = textOffsetFromPercent(speechContent, nextProgress);
    setTextOffset(nextOffset);
    if (state === 'playing') {
      try {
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

  async function backToReader() {
    await persistTtsPosition();
    await persistReadingFromTts();
    setScreen({
      name: 'reader',
      bookId,
      chapterId,
      startScrollPercent: progress,
    });
  }

  return (
    <SafeAreaView style={styles.ttsSafe}>
      <View style={styles.ttsTop}>
        <Pressable
          style={styles.ttsBackButton}
          onPress={() => {
            backToReader().catch(err => {
              console.error('Error returning to reader:', err);
              setScreen({name: 'reader', bookId, chapterId});
            });
          }}>
          <Text style={styles.ttsBackIcon}>‹</Text>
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
          <Text style={styles.ttsTopIcon}>☰</Text>
          <Text style={styles.ttsTopText}>D.S Chương</Text>
        </Pressable>
        <Pressable
          style={styles.ttsTopAction}
          onPress={() => setSettingsOpen(true)}>
          <Text style={styles.ttsTopIcon}>⚙</Text>
          <Text style={styles.ttsTopText}>Cài đặt</Text>
        </Pressable>
        <View style={styles.ttsTopAction}>
          <Text style={styles.ttsTopIcon}>?</Text>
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
            onPress={() => openChapter(chapters[currentIndex - 1])}>
            <Text
              style={[
                styles.ttsSkip,
                currentIndex <= 0 && styles.ttsSkipDisabled,
              ]}>
              ‹
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.ttsPlayButton,
              (loading || !content.trim()) && styles.ttsControlDisabled,
            ]}
            disabled={loading || !content.trim()}
            onPress={togglePlay}>
            <Text style={styles.ttsPlayText}>
              {state === 'playing' ? 'Ⅱ' : '▶'}
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.ttsSkipButton,
              currentIndex >= chapters.length - 1 && styles.ttsControlDisabled,
            ]}
            disabled={currentIndex >= chapters.length - 1}
            onPress={() => openChapter(chapters[currentIndex + 1])}>
            <Text
              style={[
                styles.ttsSkip,
                currentIndex >= chapters.length - 1 && styles.ttsSkipDisabled,
              ]}>
              ›
            </Text>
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

        <Text style={styles.ttsNowTitle} numberOfLines={2}>
          {loading
            ? 'Đang tải nội dung nghe...'
            : `${chapter?.title || 'Chưa có chương'} · ${
                source === 'online' ? 'Online' : 'Offline'
              }`}
        </Text>
        {message ? <Text style={styles.ttsMessage}>{message}</Text> : null}

        <Pressable style={styles.ttsSleepButton} onPress={openSleepTimer}>
          <Text style={styles.ttsSleepIcon}>◔</Text>
          <Text style={styles.ttsSleepText}>
            {sleepMinutes ? `Tạm dừng sau ${formatSleepLeft()}` : 'Hẹn Giờ Tắt'}
          </Text>
        </Pressable>
      </View>

      {drawerOpen ? (
        <View style={styles.ttsOverlay}>
          <Pressable
            style={styles.ttsOverlayDim}
            onPress={() => setDrawerOpen(false)}
          />
          <View style={styles.ttsChapterDrawer}>
            {chaptersLoading ? (
              <View
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                <ActivityIndicator size="large" color="#1b6f96" />
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                {chapters.map((item, index) => (
                  <Pressable
                    key={item.id}
                    style={[
                      styles.ttsChapterRow,
                      item.id === chapterId && styles.ttsChapterRowActive,
                    ]}
                    onPress={() => openChapter(item)}>
                    <Text style={styles.ttsChapterIndex}>{index + 1}</Text>
                    <Text style={styles.ttsChapterName} numberOfLines={2}>
                      {item.title}
                      {item.createdAt
                        ? ` (${item.createdAt.slice(0, 16).replace('T', ' ')})`
                        : ''}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      ) : null}

      {settingsOpen ? (
        <View style={styles.ttsOverlay}>
          <Pressable
            style={styles.ttsOverlayDim}
            onPress={() => setSettingsOpen(false)}
          />
          <View style={styles.ttsSettingsSheet}>
            <Text style={styles.ttsSheetTitle}>Cài đặt</Text>
            <Text style={styles.ttsSettingLabel}>Nguồn nghe</Text>
            <View style={styles.ttsSourceRow}>
              {[
                ['online', 'Google (Online)'],
                ['offline', 'Máy (Offline)'],
              ].map(([id, label]) => (
                <Pressable
                  key={id}
                  style={[
                    styles.ttsSourceOption,
                    source === id && styles.ttsSourceOptionActive,
                  ]}
                  onPress={() => updateSource(id as TtsSource)}>
                  <Text
                    style={[
                      styles.ttsSourceText,
                      source === id && styles.ttsSourceTextActive,
                    ]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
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
                <Text style={styles.ttsAdjustText}>−</Text>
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
                <Text style={styles.ttsAdjustText}>＋</Text>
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
                <Text style={styles.ttsAdjustText}>−</Text>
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
                <Text style={styles.ttsAdjustText}>＋</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {sleepInputOpen ? (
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
      ) : null}
    </SafeAreaView>
  );
}
