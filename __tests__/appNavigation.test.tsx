import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {BackHandler} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import App from '../App';
import type {NavigationActions} from '../src/services/NavigationContext';
import type {Screen} from '../src/types';

let mockPageName = '';
let mockActions: NavigationActions;
let mockProps: Record<string, unknown>;
let hardwareBack: (() => boolean) | undefined;
let tree: ReturnType<typeof renderer.create> | undefined;
function mockPage(name: string) {
  return function Page(props: Record<string, unknown>) {
    mockPageName = name;
    mockProps = props;
    mockActions = require('../src/services/NavigationContext').useNavigation();
    return null;
  };
}
jest.mock('../src/services/useScreenReady', () => ({
  useScreenReady: () => true,
}));
jest.mock('../src/screen/ExploreScreen', () => ({
  ExploreScreen: mockPage('explore'),
}));
jest.mock('../src/screen/LibraryScreen', () => ({
  LibraryScreen: mockPage('library'),
}));
jest.mock('../src/screen/DetailScreen', () => ({
  DetailScreen: mockPage('detail'),
}));
jest.mock('../src/screen/ReaderScreen', () => ({
  ReaderScreen: mockPage('reader'),
}));
jest.mock('../src/screen/ContentsScreen', () => ({
  ContentsScreen: mockPage('contents'),
}));
jest.mock('../src/screen/TtsScreen', () => ({TtsScreen: mockPage('tts')}));
jest.mock('../src/screen/FeatureScreen', () => ({
  FeatureScreen: mockPage('feature'),
}));
jest.mock('../src/screen/BookListScreen', () => ({
  BookListScreen: mockPage('books'),
}));
jest.mock('../src/screen/RankingScreen', () => ({
  RankingScreen: mockPage('ranking'),
}));
jest.mock('../src/screen/SearchScreen', () => ({
  SearchScreen: mockPage('search'),
}));
jest.mock('../src/screen/ProfileScreen', () => ({
  ProfileScreen: mockPage('profile'),
}));
jest.mock('../src/screen/EpubListScreen', () => ({
  EpubListScreen: mockPage('epubList'),
}));
jest.mock('../src/screen/SettingsScreen', () => ({
  SettingsScreen: mockPage('settings'),
}));

const detail: Screen = {name: 'detail', bookId: 'book'};
const reader: Screen = {
  name: 'reader',
  bookId: 'book',
  chapterId: 'one',
  backScreen: detail,
};
const contents: Screen = {name: 'contents', bookId: 'book', backScreen: reader};
beforeEach(() => {
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, callback) => {
      hardwareBack = callback as () => boolean;
      return {remove: jest.fn()};
    });
  act(() => {
    tree = renderer.create(<App />);
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  hardwareBack = undefined;
  jest.restoreAllMocks();
});

it.each(['header', 'android'])('%s back returns directly to details after selecting a chapter', method => {
  for (const screen of [
    detail,
    reader,
    contents,
    {
      name: 'reader',
      bookId: 'book',
      chapterId: 'two',
      backScreen: contents,
    } as Screen,
  ]) {
    act(() => {
      (mockProps.setScreen as NavigationActions['navigate'])(screen);
    });
  }
  expect(mockPageName).toBe('reader');
  expect(mockProps.chapterId).toBe('two');
  act(() => {
    if (method === 'header') mockActions.goBack({name: 'detail', bookId: 'book'});
    else expect(hardwareBack!()).toBe(true);
  });
  expect(mockPageName).toBe('detail');
});
it('returns from an EPUB detail to the admin list and then the account', () => {
  act(() => mockActions.navigate({name: 'profile'}));
  act(() => mockActions.navigate({name: 'epubList'}));
  expect(mockPageName).toBe('epubList');
  act(() => mockActions.navigate(detail));
  expect(mockPageName).toBe('detail');
  act(() => { hardwareBack!(); });
  expect(mockPageName).toBe('epubList');
  act(() => { hardwareBack!(); });
  expect(mockPageName).toBe('profile');
});
it('keeps history correct when several navigation actions run before React paints', () => {
  act(() => {
    mockActions.navigate(detail);
    mockActions.navigate(reader);
    mockActions.navigate(contents);
    mockActions.navigate({
      name: 'reader',
      bookId: 'book',
      chapterId: 'two',
      backScreen: contents,
    });
    mockActions.goBack();
  });
  expect(mockPageName).toBe('detail');
});
it('routes Android back through the active listening handler and cleans it up', () => {
  act(() => {
    mockActions.navigate(detail);
    mockActions.navigate(reader);
    mockActions.navigate({name: 'tts', bookId: 'book', chapterId: 'three'});
  });
  let unregister: (() => void) | undefined;
  act(() => {
    unregister = mockActions.registerBackHandler(() => {
      mockActions.returnToReader({
        name: 'reader',
        bookId: 'book',
        chapterId: 'three',
        startScrollPercent: 0.55,
      });
      return true;
    });
  });
  act(() => {
    hardwareBack!();
    unregister!();
  });
  expect(mockPageName).toBe('reader');
  expect(mockProps.chapterId).toBe('three');
  expect(mockProps.startScrollPercent).toBe(0.55);
  act(() => {
    hardwareBack!();
  });
  expect(mockPageName).toBe('detail');
});
it('lets Android handle back at the root explore page', () => {
  expect(mockPageName).toBe('explore');
  expect(hardwareBack!()).toBe(false);
});
