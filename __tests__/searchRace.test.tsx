import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {Text, TextInput} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {SearchScreen} from '../src/screen/SearchScreen';
import {searchBooks} from '../src/services/api';
import {clearAllScreenCaches} from '../src/services/screenCache';
import type {Book} from '../src/types';

jest.mock('../src/services/api', () => ({searchBooks: jest.fn()}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: jest.fn()}),
}));
let tree: ReturnType<typeof renderer.create> | undefined;
beforeEach(() => {
  jest.useFakeTimers();
  clearAllScreenCaches();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  jest.useRealTimers();
});

it('ignores an earlier search that finishes after the newest query', async () => {
  let finishFirst: ((books: Book[]) => void) | undefined;
  let finishSecond: ((books: Book[]) => void) | undefined;
  jest.mocked(searchBooks).mockImplementation(
    query =>
      new Promise(resolve => {
        if (query === 'first') {
          finishFirst = resolve;
        } else {
          finishSecond = resolve;
        }
      }),
  );
  act(() => {
    tree = renderer.create(<SearchScreen setScreen={jest.fn()} />);
  });
  act(() => {
    tree!.root.findByType(TextInput).props.onChangeText('first');
  });
  act(() => {
    jest.advanceTimersByTime(400);
  });
  act(() => {
    tree!.root.findByType(TextInput).props.onChangeText('second');
  });
  act(() => {
    jest.advanceTimersByTime(400);
  });
  await act(async () => {
    finishSecond!([{id: 'new', title: 'Newest result'}]);
  });
  await act(async () => {
    finishFirst!([{id: 'old', title: 'Stale result'}]);
  });
  const texts = tree!.root.findAllByType(Text).map(node => node.props.children);
  expect(texts).toContain('Newest result');
  expect(texts).not.toContain('Stale result');
});
