import React, {memo, useState} from 'react';
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type {Book} from '../types';

const defaultCover = require('../assets/default-book-cover.png');

type CoverProps = {
  book?: Book;
  style: StyleProp<ViewStyle>;
  variant?: 'cover' | 'banner' | 'backdrop';
};

export const BookCover = memo(function BookCover({
  book,
  style,
  variant = 'cover',
}: CoverProps) {
  const [failed, setFailed] = useState<string>();
  const cover = book?.coverUrl?.trim();
  const uri = variant === 'cover' ? cover : book?.bannerUrl?.trim() || cover;
  const remote = uri && uri !== failed ? uri : undefined;
  const backdrop = variant === 'backdrop';
  const banner = variant === 'banner';
  return (
    <View
      style={[style, s.frame, !remote && s.placeholder, backdrop && s.backdrop]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {(!backdrop || remote) && (
        <Image
          key={remote || 'placeholder'}
          source={remote ? {uri: remote} : defaultCover}
          style={s.image}
          resizeMode={!remote || banner ? 'contain' : 'cover'}
          resizeMethod={remote ? 'auto' : 'resize'}
          blurRadius={backdrop ? 12 : 0}
          onError={remote ? () => setFailed(remote) : undefined}
        />
      )}
    </View>
  );
});

const s = StyleSheet.create({
  frame: {overflow: 'hidden', flexShrink: 0},
  placeholder: {backgroundColor: '#090d13'},
  backdrop: {backgroundColor: '#243f55'},
  // A bundled image supplies intrinsic width and height. Override both, and
  // keep it out of the layout so only the card determines the aspect ratio.
  image: {...StyleSheet.absoluteFillObject, width: '100%', height: '100%'},
});
