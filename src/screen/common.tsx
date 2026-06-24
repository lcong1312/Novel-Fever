import React from 'react';
import {Image, Pressable, ScrollView, Text, View} from 'react-native';
import type {Book, ReaderSettings, Screen} from '../types';
import {styles} from './styles';

export const APP_ICON = require('../assets/app-icon.png');
export const GOOGLE_ICON = require('../assets/google.png');
export const NO_IMAGE = require('../assets/no-image.jpg');

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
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
  return book?.coverUrl ? {uri: book.coverUrl} : NO_IMAGE;
}

export function bannerSource(book?: Book) {
  return book?.bannerUrl || book?.coverUrl
    ? {uri: book.bannerUrl || book.coverUrl}
    : NO_IMAGE;
}

type IconName =
  | 'library'
  | 'explore'
  | 'ranking'
  | 'profile'
  | 'search'
  | 'menu'
  | 'filter'
  | 'settings'
  | 'close'
  | 'globe'
  | 'back'
  | 'plus'
  | 'chapters'
  | 'auto'
  | 'bookmark'
  | 'listen'
  | 'reload'
  | 'comment'
  | 'info'
  | 'download'
  | 'report'
  | 'mail'
  | 'lock';

export function AppIcon({
  name,
  active,
  size = 24,
}: {
  name: IconName;
  active?: boolean;
  size?: number;
}) {
  const color = active ? '#111' : '#b8b8b8';
  const dark = active ? '#111' : '#777';

  if (name === 'library') {
    return (
      <View style={[styles.iconBox, {width: size, height: size}]}>
        {[7, 12, 17].map((height, index) => (
          <View
            key={height}
            style={[
              styles.libraryBar,
              {
                height,
                left: index * 7 + 2,
                backgroundColor: color,
              },
            ]}
          />
        ))}
      </View>
    );
  }
  if (name === 'explore') {
    return (
      <View
        style={[
          styles.compassCircle,
          {width: size, height: size, borderColor: color},
        ]}>
        <Text style={[styles.compassNeedle, {color: dark}]}>◉</Text>
      </View>
    );
  }
  if (name === 'ranking') {
    return <Text style={[styles.iconGlyph, {fontSize: size, color}]}>★</Text>;
  }
  if (name === 'profile') {
    return (
      <View
        style={[
          styles.profileIcon,
          {width: size, height: size, borderColor: color},
        ]}>
        <View style={[styles.profileEye, {backgroundColor: color, left: 6}]} />
        <View style={[styles.profileEye, {backgroundColor: color, right: 6}]} />
        <View style={[styles.profileMouth, {borderColor: color}]} />
      </View>
    );
  }
  if (name === 'search') {
    return (
      <View style={[styles.searchIcon, {width: size, height: size}]}>
        <View style={[styles.searchCircle, {borderColor: dark}]} />
        <View style={[styles.searchHandle, {backgroundColor: dark}]} />
      </View>
    );
  }
  if (name === 'menu' || name === 'filter') {
    return (
      <View style={[styles.menuIcon, {width: size, height: size}]}>
        {[0, 1, 2].map(index => (
          <View
            key={index}
            style={[
              styles.menuLine,
              {
                width: name === 'filter' ? 18 - index * 5 : 16,
                backgroundColor: dark,
                top: 6 + index * 6,
              },
            ]}
          />
        ))}
      </View>
    );
  }
  if (name === 'settings') {
    return <Text style={[styles.iconGlyph, {fontSize: size - 3, color: dark}]}>⚙</Text>;
  }
  if (name === 'close') {
    return <Text style={[styles.iconGlyph, {fontSize: size + 3, color: '#111'}]}>×</Text>;
  }
  if (name === 'globe') {
    return <Text style={[styles.iconGlyph, {fontSize: size - 2, color: '#333'}]}>◎</Text>;
  }
  if (name === 'back') {
    return <Text style={[styles.iconGlyph, {fontSize: size + 5, color: '#fff'}]}>‹</Text>;
  }
  if (name === 'plus') {
    return <Text style={[styles.iconGlyph, {fontSize: size - 6, color: '#fff'}]}>＋</Text>;
  }
  if (name === 'mail') {
    return <Text style={[styles.iconGlyph, {fontSize: size - 7, color: '#999'}]}>✉</Text>;
  }
  if (name === 'lock') {
    return <Text style={[styles.iconGlyph, {fontSize: size - 7, color: '#999'}]}>▣</Text>;
  }

  const simple: Record<string, string> = {
    chapters: '☰',
    auto: 'A',
    bookmark: '□',
    listen: 'Ω',
    reload: '↻',
    comment: '▤',
    info: '▣',
    download: '☁',
    report: '⚐',
  };
  return <Text style={[styles.iconGlyph, {fontSize: size - 4, color: dark}]}>{simple[name]}</Text>;
}

export function TopAction({
  children,
  icon,
  onPress,
}: {
  children?: string;
  icon?: IconName;
  onPress?: () => void;
}) {
  return (
    <Pressable style={styles.topAction} onPress={onPress}>
      {icon ? (
        <AppIcon name={icon} size={24} />
      ) : (
        <Text style={styles.topActionText}>{children}</Text>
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
}: {
  books: Book[];
  onOpen: (book: Book) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {books.slice(0, 8).map(book => (
        <Pressable key={book.id} onPress={() => onOpen(book)}>
          <Image source={coverSource(book)} style={styles.tinyCover} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function SectionTitle({title}: {title: string}) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.chevron}>›</Text>
    </View>
  );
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
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Pressable style={styles.stepButton} onPress={plus}>
          <Text style={styles.stepText}>＋</Text>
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
