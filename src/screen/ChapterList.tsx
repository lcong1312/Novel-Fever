import React, {memo, useCallback} from 'react';
import {FlatList, Pressable, StyleSheet, Text, View} from 'react-native';
import type {Chapter} from '../types';
import {AppIcon} from './Icon';
import {EmptyState} from './LoadingState';

const ROW_HEIGHT = 76;
const ChapterRow = memo(function ChapterRow({
  chapter,
  active,
  onSelect,
}: {
  chapter: Chapter;
  active: boolean;
  onSelect: (chapter: Chapter) => void;
}) {
  return (
    <Pressable
      onPress={() => onSelect(chapter)}
      style={[layout.row, active && layout.active]}
      accessibilityRole="button"
      accessibilityState={{selected: active}}
      accessibilityLabel={`Chương ${chapter.index}: ${chapter.title}`}>
      <Text style={[layout.index, active && layout.accent]}>
        {chapter.index}
      </Text>
      <View style={layout.content}>
        <Text numberOfLines={2} style={[layout.title, active && layout.accent]}>
          {chapter.title}
        </Text>
        {chapter.createdAt ? (
          <Text style={layout.date}>
            {chapter.createdAt.slice(0, 16).replace('T', ' ')}
          </Text>
        ) : null}
      </View>
      {active ? (
        <AppIcon name="check" size={18} active />
      ) : chapter.price ? (
        <AppIcon name="lock" size={18} />
      ) : null}
    </Pressable>
  );
});

export const ChapterList = memo(function ChapterList({
  chapters,
  currentChapterId,
  onSelect,
  scrollToCurrent = false,
  initialIndex = 0,
  onScrollIndex,
}: {
  chapters: Chapter[];
  currentChapterId?: string;
  onSelect: (chapter: Chapter) => void;
  scrollToCurrent?: boolean;
  initialIndex?: number;
  onScrollIndex?: (index: number) => void;
}) {
  const renderItem = useCallback(
    ({item}: {item: Chapter}) => (
      <ChapterRow
        chapter={item}
        active={item.id === currentChapterId}
        onSelect={onSelect}
      />
    ),
    [currentChapterId, onSelect],
  );
  const currentIndex = scrollToCurrent
    ? chapters.findIndex(item => item.id === currentChapterId)
    : Math.max(0, Math.min(initialIndex, chapters.length - 1));
  return (
    <FlatList
      showsVerticalScrollIndicator={false}
      style={layout.list}
      data={chapters}
      renderItem={renderItem}
      keyExtractor={item => item.id}
      extraData={currentChapterId}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={5}
      scrollEventThrottle={100}
      onScroll={
        onScrollIndex
          ? event =>
              onScrollIndex(
                Math.floor(event.nativeEvent.contentOffset.y / ROW_HEIGHT),
              )
          : undefined
      }
      initialScrollIndex={currentIndex > 0 ? currentIndex : undefined}
      getItemLayout={(_data, index) => ({
        length: ROW_HEIGHT,
        offset: ROW_HEIGHT * index,
        index,
      })}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={<EmptyState message="Chưa có chương truyện." />}
    />
  );
});
const layout = StyleSheet.create({
  list: {flex: 1},
  row: {
    height: ROW_HEIGHT,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
    gap: 12,
  },
  active: {backgroundColor: '#eaf4f9'},
  index: {width: 44, color: '#94a3b8', fontSize: 13, textAlign: 'center'},
  content: {flex: 1},
  title: {fontSize: 14, lineHeight: 19, color: '#1e293b'},
  date: {fontSize: 11, color: '#94a3b8', marginTop: 4},
  accent: {color: '#1b6f96', fontWeight: '600'},
});
