import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextStyle,
  View,
} from 'react-native';
import {
  getChapter,
  getChapters,
  unlockChapter,
} from '../services/api';
import {
  defaultSettings,
  getAuthToken,
  getOfflineChapter,
  getOfflineChapters,
  getProgress,
  getSettings,
  saveChapter,
  saveProgress,
} from '../services/storage';
import {tts, type TtsState} from '../services/tts';
import type {Chapter, ReaderSettings, Screen} from '../types';
import {AppIcon, readerFontFamily, readerPalette, SheetTool} from './common';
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
  const [settings, setReaderSettings] = useState<ReaderSettings>(defaultSettings);
  const [panelOpen, setPanelOpen] = useState(false);
  const [ttsState, setTtsState] = useState<TtsState>('idle');
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getSettings(),
      getChapters(bookId).catch(() => getOfflineChapters(bookId)),
      getOfflineChapter(chapterId).then(offline => offline || getChapter(bookId, chapterId)),
    ]).then(async ([settingsValue, chapterList, chapterValue]) => {
      if (!alive) {
        return;
      }
      setReaderSettings(settingsValue);
      setChapters(chapterList.sort((a, b) => a.index - b.index));
      setChapter(chapterValue);
      const progress = await getProgress(bookId);
      if (progress?.chapterId === chapterId) {
        setTimeout(() => scrollRef.current?.scrollTo({y: progress.scrollOffset, animated: false}), 50);
      }
    });
    return () => {
      alive = false;
      tts.stop();
    };
  }, [bookId, chapterId]);

  useEffect(() => {
    if (startTts && chapter?.content && ttsState !== 'playing') {
      toggleTts();
    }
  }, [chapter?.content, startTts, ttsState]);

  const currentIndex = Math.max(0, chapters.findIndex(item => item.id === chapterId));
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

  async function toggleTts() {
    if (ttsState === 'playing') {
      await tts.stop();
      setTtsState('idle');
      return;
    }
    tts.setRate(settings.ttsRate);
    tts.setPitch(settings.ttsPitch);
    await tts.speak(content);
    setTtsState('playing');
  }

  async function unlockCurrentChapter() {
    if (!chapter) {
      return;
    }
    const token = (await getAuthToken()) || undefined;
    await unlockChapter(chapter.id, token).catch(() => undefined);
    const full = await getChapter(bookId, chapter.id).catch(() => chapter);
    setChapter(full);
  }

  function openChapter(offset: number) {
    const next = chapters[currentIndex + offset];
    if (next) {
      setScreen({name: 'reader', bookId, chapterId: next.id});
    }
  }

  return (
    <SafeAreaView style={[styles.readerSafe, {backgroundColor: palette.bg}]}>
      <View style={styles.readerTopBar}>
        <Pressable onPress={() => setScreen({name: 'detail', bookId})}>
          <Text style={styles.readerBack}>‹ {chapter?.title || 'Chương'}</Text>
        </Pressable>
        <Pressable onPress={() => setPanelOpen(true)}>
          <Text style={styles.readerGear}>⚙</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.readerScroll}
        contentContainerStyle={styles.readerContent}
        pagingEnabled={settings.readingMode === 'paging'}
        scrollEventThrottle={800}
        onScroll={event =>
          saveProgress({
            bookId,
            chapterId,
            scrollOffset: event.nativeEvent.contentOffset.y,
            updatedAt: new Date().toISOString(),
          })
        }>
        <Text style={[styles.readerHeading, {color: palette.text}]}>
          {chapter?.title || 'Đang mở chương'}
        </Text>
        {content.split(/\n{2,}/).map((para, index) => (
          <Text key={`${index}-${para.slice(0, 8)}`} style={[styles.readerParagraph, readerTextStyle]}>
            {para}
          </Text>
        ))}
      </ScrollView>
      {panelOpen ? (
        <View style={styles.readerDim}>
          <Pressable style={styles.dimTouch} onPress={() => setPanelOpen(false)} />
          <View style={styles.readerSheet}>
            <View style={styles.sheetTabs}>
              <Text style={[styles.sheetTab, styles.sheetTabActive]}>Thông tin</Text>
              <Text style={styles.sheetTab}>Cài đặt</Text>
              <Pressable onPress={() => setPanelOpen(false)}>
                <Text style={styles.collapseIcon}>⌄</Text>
              </Pressable>
            </View>
            <View style={styles.progressBox}>
              <Text style={styles.progressText}>
                {currentIndex + 1} / {chapters.length || 1}
              </Text>
              <View style={styles.readerProgressTrack}>
                <View style={styles.readerProgressFill} />
              </View>
              <View style={styles.readerTools}>
                <SheetTool label="D.S Chương" icon="chapters" onPress={() => setScreen({name: 'contents', bookId})} />
                <SheetTool label="Tự động" icon="auto" onPress={() => openChapter(1)} />
                <SheetTool label="Đánh dấu" icon="bookmark" />
                <SheetTool label="Nghe" icon="listen" onPress={() => setScreen({name: 'tts', bookId, chapterId})} />
              </View>
            </View>
            {[
              ['reload', 'Tải lại nội dung'],
              ['comment', 'Bình luận (889)'],
              ['info', 'Thông tin truyện'],
              ['download', 'Tải truyện'],
              ['unlock', 'Mở khóa chương'],
              ['prev', 'Chương trước'],
              ['next', 'Chương sau'],
              ['report', 'Báo lỗi'],
            ].map(([icon, label]) => (
              <Pressable
                key={label}
                style={styles.sheetRow}
                onPress={() => {
                  if (icon === 'comment') {
                    setScreen({name: 'comments', bookId, chapterId});
                  } else if (icon === 'info') {
                    setScreen({name: 'detail', bookId});
                  } else if (icon === 'report') {
                    setScreen({name: 'report', bookId, chapterId});
                  } else if (icon === 'download' && chapter) {
                    saveChapter({...chapter, downloadedAt: new Date().toISOString()});
                  } else if (icon === 'unlock') {
                    unlockCurrentChapter();
                  } else if (icon === 'prev') {
                    openChapter(-1);
                  } else if (icon === 'next') {
                    openChapter(1);
                  }
                }}>
                <AppIcon name={icon as Parameters<typeof AppIcon>[0]['name']} size={24} />
                <Text style={styles.sheetRowText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
