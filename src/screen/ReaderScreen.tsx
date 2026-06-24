import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextStyle,
  View,
} from 'react-native';
import {getBook, getChapter, getChapters, syncReading} from '../services/api';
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
import type {Chapter, ReaderSettings, Screen} from '../types';
import {
  AppIcon,
  READER_FONTS,
  readerFontFamily,
  readerPalette,
  SheetTool,
} from './common';
import {styles} from './styles';

export function ReaderScreen({
  bookId,
  chapterId,
  setScreen,
  startTts = false,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
  startTts?: boolean;
}) {
  const [chapter, setChapter] = useState<Chapter>();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [settings, setReaderSettings] =
    useState<ReaderSettings>(defaultSettings);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'info' | 'settings'>('info');
  const [sliderWidth, setSliderWidth] = useState(0);
  const [ttsState, setTtsState] = useState<TtsState>('idle');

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

  useEffect(() => {
    let alive = true;
    setLoading(true);
    isNavigatingRef.current = false;
    Promise.all([
      getSettings(),
      getBook(bookId).catch(async err => {
        console.error('Error loading reader book:', err);
        return (await getOfflineBooks()).find(item => item.id === bookId);
      }),
      getChapters(bookId).catch(err => {
        console.error('Error loading chapters:', err);
        return getOfflineChapters(bookId);
      }),
      getAuthToken()
        .then(token =>
          getChapter(bookId, chapterId, token || undefined).catch(async err => {
            console.error('Error downloading chapter for offline:', err);
            const offline = await getOfflineChapter(chapterId);
            if (offline) {
              return offline;
            }
            throw err;
          }),
        )
        .catch(err => {
          console.error('Error loading chapter content:', err);
          throw err;
        }),
      getAuthToken(),
    ])
      .then(
        async ([
          settingsValue,
          bookValue,
          chapterList,
          chapterValue,
          token,
        ]) => {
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
              : 0;

          if (bookValue) {
            await saveBook(bookValue);
          }
          await saveChapters(sortedChapters);
          await saveChapter({
            ...chapterValue,
            downloadedAt: chapterValue.downloadedAt || new Date().toISOString(),
          });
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
          if (scrollOffset > 0) {
            setTimeout(
              () =>
                scrollRef.current?.scrollTo({y: scrollOffset, animated: false}),
              50,
            );
          }
        },
      )
      .catch(err => {
        console.error('Error loading chapter content:', err);
        if (alive) {
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      tts.stop();
    };
  }, [bookId, chapterId]);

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

  const toggleTts = useCallback(async () => {
    if (ttsState === 'playing') {
      await tts.stop();
      setTtsState('idle');
      return;
    }
    tts.setRate(settings.ttsRate);
    tts.setPitch(settings.ttsPitch);
    await tts.speak(content);
    setTtsState('playing');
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
          onPress={() => setScreen({name: 'detail', bookId})}>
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
            const paddingToBottom = 50;
            const isAtBottom =
              layoutMeasurement.height + contentOffset.y >=
              contentSize.height - paddingToBottom;

            saveProgress({
              bookId,
              chapterId,
              chapterIndex: chapter?.index || currentIndex + 1,
              chapterTitle: chapter?.title,
              scrollOffset: contentOffset.y,
              updatedAt: new Date().toISOString(),
            });

            if (
              isAtBottom &&
              !loading &&
              !isNavigatingRef.current &&
              contentOffset.y > 0
            ) {
              const nextChapter = chapters[currentIndex + 1];
              if (nextChapter) {
                isNavigatingRef.current = true;
                setScreen({name: 'reader', bookId, chapterId: nextChapter.id});
              }
            }
          }}>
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
                        onPress={() => setScreen({name: 'contents', bookId})}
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
                    ['reload', 'Tải lại nội dung'],
                    ['comment', 'Bình luận (889)'],
                    ['info', 'Thông tin truyện'],
                  ].map(([icon, label]) => (
                    <Pressable
                      key={label}
                      style={styles.sheetRow}
                      onPress={() => {
                        if (icon === 'comment') {
                          setScreen({name: 'comments', bookId, chapterId});
                        } else if (icon === 'info') {
                          setScreen({name: 'detail', bookId});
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
    </SafeAreaView>
  );
}
