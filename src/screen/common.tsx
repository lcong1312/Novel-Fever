import React from 'react';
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
  | 'lock'
  | 'unlock'
  | 'prev'
  | 'next'
  | 'book';

export function AppIcon({
  name,
  active,
  size = 24,
  color: colorOverride,
}: {
  name: IconName;
  active?: boolean;
  size?: number;
  color?: string;
}) {
  const color = colorOverride || (active ? '#1b6f96' : '#94a3b8');
  const dark = colorOverride || (active ? '#1b6f96' : '#64748b');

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
    return (
      <Text style={[styles.iconGlyph, {fontSize: size - 3, color: dark}]}>
        ⚙
      </Text>
    );
  }
  if (name === 'close') {
    return (
      <Text style={[styles.iconGlyph, {fontSize: size + 3, color: '#111'}]}>
        ×
      </Text>
    );
  }
  if (name === 'globe') {
    return (
      <Text style={[styles.iconGlyph, {fontSize: size - 2, color: '#333'}]}>
        ◎
      </Text>
    );
  }
  if (name === 'back') {
    return (
      <View style={[styles.vectorArrow, {width: size, height: size}]}>
        <View
          style={[
            styles.vectorArrowHead,
            {borderColor: dark, left: size * 0.1},
          ]}
        />
        <View
          style={[
            styles.vectorArrowStem,
            {backgroundColor: dark, left: size * 0.15, width: size * 0.6},
          ]}
        />
      </View>
    );
  }
  if (name === 'plus') {
    return (
      <Text style={[styles.iconGlyph, {fontSize: size - 6, color: '#fff'}]}>
        ＋
      </Text>
    );
  }
  if (name === 'mail') {
    return (
      <Text style={[styles.iconGlyph, {fontSize: size - 7, color: dark}]}>
        ✉
      </Text>
    );
  }

  // Vector icons for bottom sheet / reader tools
  if (name === 'chapters') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
          gap: 3,
        }}>
        {[0, 1, 2].map(i => (
          <View
            key={i}
            style={{
              width: size - 4,
              height: 2,
              backgroundColor: dark,
              borderRadius: 1,
            }}
          />
        ))}
      </View>
    );
  }
  if (name === 'auto') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: 0,
            height: 0,
            backgroundColor: 'transparent',
            borderStyle: 'solid',
            borderLeftWidth: size - 12,
            borderRightWidth: 0,
            borderTopWidth: (size - 14) / 2,
            borderBottomWidth: (size - 14) / 2,
            borderLeftColor: dark,
            borderRightColor: 'transparent',
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            left: 1,
          }}
        />
      </View>
    );
  }
  if (name === 'book') {
    const w = size - 4;
    const h = size - 2;
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: w,
            height: h,
            backgroundColor: dark,
            borderRadius: 2,
            position: 'relative',
          }}>
          <View
            style={{
              position: 'absolute',
              bottom: 1,
              left: 1,
              right: 1,
              height: 1.5,
              backgroundColor: '#fff',
              opacity: 0.8,
            }}
          />
          <View
            style={{
              position: 'absolute',
              right: 3,
              top: 0,
              width: 2,
              height: h * 0.4,
              backgroundColor: '#f1f5f9',
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'bookmark') {
    const w = size - 10;
    const h = size - 4;
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: w,
            height: h,
            borderWidth: 2,
            borderColor: dark,
            borderBottomWidth: 0,
            borderRadius: 2,
            position: 'relative',
          }}>
          <View
            style={{
              position: 'absolute',
              bottom: -2,
              left: -2,
              width: w / 2 + 1.4,
              height: 2,
              backgroundColor: dark,
              transform: [{skewY: '25deg'}, {translateY: -w / 6}],
            }}
          />
          <View
            style={{
              position: 'absolute',
              bottom: -2,
              right: -2,
              width: w / 2 + 1.4,
              height: 2,
              backgroundColor: dark,
              transform: [{skewY: '-25deg'}, {translateY: -w / 6}],
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'listen') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 6,
            height: size - 6,
            borderWidth: 2,
            borderColor: dark,
            borderBottomWidth: 0,
            borderTopLeftRadius: (size - 6) / 2,
            borderTopRightRadius: (size - 6) / 2,
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexDirection: 'row',
            paddingHorizontal: 0,
          }}>
          <View
            style={{
              width: 3,
              height: 7,
              backgroundColor: dark,
              borderRadius: 1.5,
              position: 'absolute',
              left: -2,
              bottom: -1,
            }}
          />
          <View
            style={{
              width: 3,
              height: 7,
              backgroundColor: dark,
              borderRadius: 1.5,
              position: 'absolute',
              right: -2,
              bottom: -1,
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'reload') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 6,
            height: size - 6,
            borderRadius: (size - 6) / 2,
            borderWidth: 2,
            borderColor: dark,
            borderTopColor: 'transparent',
            transform: [{rotate: '-45deg'}],
            justifyContent: 'flex-start',
            alignItems: 'center',
          }}>
          <View
            style={{
              position: 'absolute',
              top: -2,
              right: -3,
              width: 0,
              height: 0,
              borderStyle: 'solid',
              borderLeftWidth: 4,
              borderRightWidth: 4,
              borderBottomWidth: 6,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderBottomColor: dark,
              transform: [{rotate: '90deg'}],
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'comment') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 4,
            height: size - 8,
            borderRadius: 3,
            borderWidth: 2,
            borderColor: dark,
            position: 'relative',
          }}>
          <View
            style={{
              position: 'absolute',
              bottom: -5,
              left: 3,
              width: 0,
              height: 0,
              borderStyle: 'solid',
              borderLeftWidth: 4,
              borderRightWidth: 0,
              borderTopWidth: 4,
              borderBottomWidth: 0,
              borderLeftColor: dark,
              borderTopColor: 'transparent',
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'info') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 4,
            height: size - 4,
            borderRadius: (size - 4) / 2,
            borderWidth: 2,
            borderColor: dark,
            justifyContent: 'center',
            alignItems: 'center',
          }}>
          <View
            style={{
              width: 2,
              height: 2,
              backgroundColor: dark,
              borderRadius: 1,
              marginBottom: 2,
            }}
          />
          <View
            style={{
              width: 2,
              height: 6,
              backgroundColor: dark,
              borderRadius: 1,
            }}
          />
        </View>
      </View>
    );
  }
  if (name === 'download') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View style={{alignItems: 'center', marginBottom: 2}}>
          <View style={{width: 2, height: size - 16, backgroundColor: dark}} />
          <View
            style={{
              width: 0,
              height: 0,
              borderStyle: 'solid',
              borderLeftWidth: 4,
              borderRightWidth: 4,
              borderTopWidth: 4,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderTopColor: dark,
              marginTop: -1,
            }}
          />
        </View>
        <View
          style={{
            width: size - 4,
            height: 4,
            borderWidth: 2,
            borderColor: dark,
            borderTopWidth: 0,
            position: 'absolute',
            bottom: 2,
          }}
        />
      </View>
    );
  }
  if (name === 'lock') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 12,
            height: size - 10,
            borderWidth: 2,
            borderColor: dark,
            borderBottomWidth: 0,
            borderTopLeftRadius: (size - 12) / 2,
            borderTopRightRadius: (size - 12) / 2,
            position: 'absolute',
            top: 1,
          }}
        />
        <View
          style={{
            width: size - 8,
            height: size - 12,
            borderRadius: 2,
            borderWidth: 2,
            borderColor: dark,
            position: 'absolute',
            bottom: 2,
            backgroundColor: '#fff',
            justifyContent: 'center',
            alignItems: 'center',
          }}>
          <View style={{width: 2, height: 4, backgroundColor: dark}} />
        </View>
      </View>
    );
  }
  if (name === 'unlock') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: size - 12,
            height: size - 10,
            borderWidth: 2,
            borderColor: dark,
            borderBottomWidth: 0,
            borderTopLeftRadius: (size - 12) / 2,
            borderTopRightRadius: (size - 12) / 2,
            position: 'absolute',
            top: 1,
            left: 3,
            transform: [{rotate: '-15deg'}],
          }}
        />
        <View
          style={{
            width: size - 8,
            height: size - 12,
            borderRadius: 2,
            borderWidth: 2,
            borderColor: dark,
            position: 'absolute',
            bottom: 2,
            backgroundColor: '#fff',
            justifyContent: 'center',
            alignItems: 'center',
          }}>
          <View style={{width: 2, height: 4, backgroundColor: dark}} />
        </View>
      </View>
    );
  }
  if (name === 'prev') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderLeftWidth: 2,
            borderBottomWidth: 2,
            borderColor: dark,
            transform: [{rotate: '45deg'}],
            left: 2,
          }}
        />
      </View>
    );
  }
  if (name === 'next') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRightWidth: 2,
            borderTopWidth: 2,
            borderColor: dark,
            transform: [{rotate: '45deg'}],
            right: 2,
          }}
        />
      </View>
    );
  }
  if (name === 'report') {
    return (
      <View
        style={{
          width: size,
          height: size,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: 0,
            height: 0,
            borderStyle: 'solid',
            borderLeftWidth: 8,
            borderRightWidth: 8,
            borderBottomWidth: 14,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: dark,
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
          }}>
          <View
            style={{
              position: 'absolute',
              top: 3,
              width: 2,
              height: 5,
              backgroundColor: '#fff',
              borderRadius: 0.5,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: 9,
              width: 2,
              height: 2,
              backgroundColor: '#fff',
              borderRadius: 1,
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <Text style={[styles.iconGlyph, {fontSize: size - 4, color: dark}]}>?</Text>
  );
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
    <Pressable style={styles.topAction} onPress={onPress}>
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
      <Text style={styles.chevron}>›</Text>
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
