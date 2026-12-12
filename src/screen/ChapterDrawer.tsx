import React, {memo} from 'react';
import {Modal, Pressable, StyleSheet, Text, View} from 'react-native';
import {useScreenReady} from '../services/useScreenReady';
import type {Chapter} from '../types';
import {ChapterList} from './ChapterList';
import {AppIcon} from './Icon';
import {LoadingState} from './LoadingState';

export const ChapterDrawer = memo(function ChapterDrawer({
  chapters,
  chapterId,
  loading,
  onClose,
  onSelect,
}: {
  chapters: Chapter[];
  chapterId: string;
  loading: boolean;
  onClose: () => void;
  onSelect: (chapter: Chapter) => void;
}) {
  const ready = useScreenReady('chapter-drawer');
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={layout.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Đóng danh sách chương"
        />
        <View style={layout.sheet}>
          <View style={layout.header}>
            <Text style={layout.title}>
              Danh sách chương ({chapters.length})
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Đóng danh sách chương">
              <AppIcon name="close" />
            </Pressable>
          </View>
          {!ready || loading ? (
            <LoadingState label="Đang tải danh sách chương..." />
          ) : (
            <ChapterList
              chapters={chapters}
              currentChapterId={chapterId}
              onSelect={onSelect}
              scrollToCurrent
            />
          )}
        </View>
      </View>
    </Modal>
  );
});
const layout = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '88%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    minHeight: 64,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomColor: '#e2e8f0',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {fontSize: 17, fontWeight: '700', color: '#0f172a'},
});
