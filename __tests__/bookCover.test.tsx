import React from 'react';
import {afterEach, expect, it} from '@jest/globals';
import {Image, StyleSheet, View} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {BookCover} from '../src/screen/BookCover';
import {styles} from '../src/screen/styles';

const fallback = require('../src/assets/default-book-cover.png');
const book = {id: 'epub-1', title: 'Nhật ký trên đảo', source: 'Import Epub'};
let tree: ReturnType<typeof renderer.create>;

afterEach(() => {
  act(() => tree.unmount());
});

it('keeps bundled artwork inside a recommendation slot with no intrinsic sizing', () => {
  act(() => {
    tree = renderer.create(
      <BookCover book={book} style={styles.recommendCover} />,
    );
  });
  const frame = tree.root.findByType(View);
  expect(StyleSheet.flatten(frame.props.style)).toMatchObject({
    width: '100%',
    aspectRatio: 0.74,
    overflow: 'hidden',
  });
  const image = tree.root.findByType(Image);
  expect(image.props.source).toBe(fallback);
  expect(image.props.resizeMode).toBe('contain');
  expect(StyleSheet.flatten(image.props.style)).toMatchObject({
    position: 'absolute',
    width: '100%',
    height: '100%',
  });
});

it('falls back when an image fails and loads the real cover of a new book in the same row', () => {
  const uri = 'https://example.invalid/broken-cover.jpg';
  act(() => {
    tree = renderer.create(
      <BookCover book={{...book, coverUrl: uri}} style={styles.libraryCover} />,
    );
  });
  const image = () => tree.root.findByType(Image);
  expect(image().props.source).toEqual({uri});
  act(() => image().props.onError());
  expect(image().props.source).toBe(fallback);
  expect(image().props.onError).toBeUndefined();
  const next = 'https://example.invalid/cover.png';
  act(() => {
    tree.update(
      <BookCover
        book={{...book, id: 'epub-2', coverUrl: next}}
        style={styles.libraryCover}
      />,
    );
  });
  expect(image().props.source).toEqual({uri: next});
  expect(image().props.resizeMode).toBe('cover');
});

it('fits the whole logo into banners and avoids enlarging it behind the book details', () => {
  act(() => {
    tree = renderer.create(
      <BookCover
        variant="banner"
        book={{...book, coverUrl: ' '}}
        style={styles.heroImageFill}
      />,
    );
  });
  expect(tree.root.findByType(Image).props.resizeMode).toBe('contain');
  act(() => {
    tree.update(
      <BookCover
        variant="backdrop"
        book={book}
        style={styles.detailBackdrop}
      />,
    );
  });
  expect(tree.root.findAllByType(Image)).toHaveLength(0);
});
