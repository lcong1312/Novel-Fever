import React from 'react';
import {AppIcon, type IconName} from './Icon';
export {AppIcon} from './Icon';
import {Image, Pressable, ScrollView, Text, View} from 'react-native';
import type {Book, ReaderSettings, Screen} from '../types';
import {styles} from './styles';

export const APP_ICON = require('../assets/app-icon.png');
export const GOOGLE_ICON = require('../assets/google.png');
export const NO_IMAGE = require('../assets/no-image.jpg');

export const sleep = (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));
export const stars = '★★★★★';
export const rankingTabs = [
  ['view', 'Lượt đọc'],
  ['vote', 'Đề cử'],
  ['unlock', 'Mở khóa'],
  ['gift', 'Tặng thưởng'],
  ['comment', 'Bình luận'],
] as const;

export const READER_FONTS: ReaderSettings['fontFamily'][] = [
  'Nunito Sans',
  'AvenirNext',
  'Merriweather',
  'Rubik',
  'Karla',
  'Verdana',
  'Arial',
  'Century',
  'Bookerly',
  'Noto Sans',
  'Helvetica Neue',
  'Palatino',
];

export function compact(value?: number) {
  if (!value) {
    return '0';
  }
  return value > 999 ? `${Math.round(value / 100) / 10}k` : String(value);
}

export function snippet(value = '', max = 92) {
  return value.length > max ? `${value.slice(0, max).trim()}...` : value;
}

export function coverSource(book?: Book) {
  return book?.coverUrl ? {uri: book.coverUrl} : APP_ICON;
}

export function bannerSource(book?: Book) {
  return book?.bannerUrl || book?.coverUrl
    ? {uri: book.bannerUrl || book.coverUrl}
    : NO_IMAGE;
}

export function TopAction({
  children,
  icon,
  onPress,
  color,
}: {
  children?: string;
  icon?: IconName;
  onPress?: () => void;
  color?: string;
}) {
  return (
    <Pressable
      style={styles.topAction}
      onPress={onPress}
      hitSlop={8}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={
        icon
          ? (
              {
                back: 'Quay lại',
                close: 'Đóng',
                search: 'Tìm kiếm',
                filter: 'Bộ lọc',
                settings: 'Cài đặt',
                menu: 'Menu',
              } as Partial<Record<IconName, string>>
            )[icon]
          : children
      }>
      {icon ? (
        <AppIcon name={icon} size={24} color={color} />
      ) : (
        <Text style={[styles.topActionText, color ? {color} : null]}>
          {children}
        </Text>
      )}
    </Pressable>
  );
}

export function BottomNav({
  active,
  setScreen,
}: {
  active: 'library' | 'explore' | 'ranking' | 'profile';
  setScreen: (screen: Screen) => void;
}) {
  const tabs = [
    ['library', 'Tủ Truyện'],
    ['explore', 'Khám Phá'],
    ['ranking', 'Xếp Hạng'],
    ['profile', 'Tài Khoản'],
  ] as const;

  return (
    <View style={styles.bottomNav}>
      {tabs.map(([id, label]) => (
        <Pressable
          key={id}
          style={styles.navButton}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{selected: active === id}}
          onPress={() => setScreen({name: id})}>
          <AppIcon name={id} active={active === id} size={23} />
          <Text style={[styles.navLabel, active === id && styles.navActive]}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function HorizontalCovers({
  books,
  onOpen,
  selectedBookId,
}: {
  books: Book[];
  onOpen: (book: Book) => void;
  selectedBookId?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {books.slice(0, 20).map((book, index) => (
        <Pressable key={`${book.id}-${index}`} onPress={() => onOpen(book)}>
          <Image
            source={coverSource(book)}
            style={[
              styles.tinyCover,
              selectedBookId === book.id && styles.tinyCoverActive,
            ]}
          />
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function SectionTitle({
  title,
  onPress,
}: {
  title: string;
  onPress?: () => void;
}) {
  const content = (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <AppIcon name="chevron" size={22} color="#64748b" />
    </View>
  );
  if (onPress) {
    return <Pressable onPress={onPress}>{content}</Pressable>;
  }
  return content;
}

export function SheetTool({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Pressable style={styles.sheetTool} onPress={onPress}>
      <AppIcon name={icon as IconName} size={28} />
      <Text style={styles.sheetToolLabel}>{label}</Text>
    </Pressable>
  );
}

export function Stepper({
  label,
  minus,
  plus,
}: {
  label: string;
  minus: () => void;
  plus: () => void;
}) {
  return (
    <View>
      <Text style={styles.settingLabel}>{label}</Text>
      <View style={styles.stepRow}>
        <Pressable style={styles.stepButton} onPress={minus}>
          <AppIcon name="minus" size={20} />
        </Pressable>
        <Pressable style={styles.stepButton} onPress={plus}>
          <AppIcon name="plus" size={20} />
        </Pressable>
      </View>
    </View>
  );
}

export function readerPalette(theme: ReaderSettings['theme']) {
  if (theme === 'dark') {
    return {bg: '#161616', text: '#eeeeee'};
  }
  if (theme === 'green') {
    return {bg: '#eaf3e8', text: '#202820'};
  }
  if (theme === 'brown') {
    return {bg: '#dac6ac', text: '#2d231a'};
  }
  if (theme === 'cream') {
    return {bg: '#f5ead7', text: '#222222'};
  }
  return {bg: '#ffffff', text: '#191919'};
}

export function readerFontFamily(font?: ReaderSettings['fontFamily']) {
  if (!font) {
    return undefined;
  }
  if (['Merriweather', 'Century', 'Bookerly', 'Palatino'].includes(font)) {
    return 'serif';
  }
  if (['Verdana', 'Arial'].includes(font)) {
    return font;
  }
  return undefined;
}
