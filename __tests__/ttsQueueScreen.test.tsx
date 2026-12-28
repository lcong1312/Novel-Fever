import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {afterEach, expect, it, jest} from '@jest/globals';
import {TtsScreen} from '../src/screen/TtsScreen';
import {tts} from '../src/services/tts';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({replace: jest.fn(), returnToReader: jest.fn()}),
  useScreenBack: jest.fn(),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/readingSync', () => ({
  saveReadingProgress: jest.fn(async () => undefined),
}));
jest.mock('../src/services/storage', () => {
  const actual = jest.requireActual<typeof import('../src/services/storage')>(
    '../src/services/storage',
  );
  const chapters = [
    {
      id: 'first',
      bookId: 'book',
      index: 1,
      title: 'Chương đầu',
      content: 'Nội dung chương đầu.',
    },
    {
      id: 'second',
      bookId: 'book',
      index: 2,
      title: 'Chương kế tiếp',
      content: 'Nội dung chương kế tiếp.',
    },
  ];
  return {
    ...actual,
    getAuthToken: jest.fn(async () => 'queue-session'),
    getSettings: jest.fn(async () => actual.defaultSettings),
    getOfflineBooks: jest.fn(async () => [{id: 'book', title: 'Tên truyện'}]),
    getOfflineChapter: jest.fn(async (id: string) =>
      chapters.find(chapter => chapter.id === id),
    ),
    getOfflineChapters: jest.fn(async () => chapters),
    getTtsProgress: jest.fn(async () => undefined),
    saveTtsProgress: jest.fn(async () => undefined),
  };
});
jest.mock('../src/services/tts', () => ({
  tts: {
    checkAccess: jest.fn(async () => undefined),
    subscribeAccessDenied: jest.fn(() => ({remove: jest.fn()})),
    state: 'playing',
    voiceId: '',
    stop: jest.fn(async () => undefined),
    setVoice: jest.fn(),
    setSleepTimer: jest.fn(async () => undefined),
    setRate: jest.fn(),
    setPitch: jest.fn(),
    isBatteryOptimizationDisabled: jest.fn(async () => true),
    startNarration: jest.fn(async () => true),
    getNarrationChapter: jest.fn(() => undefined),
    subscribe: jest.fn(() => ({remove: jest.fn()})),
    subscribeGenerationErrors: jest.fn(() => ({remove: jest.fn()})),
    subscribeRecovery: jest.fn(() => ({remove: jest.fn()})),
    retryChapter: jest.fn((operation: () => Promise<unknown>) => operation()),
    getStatus: jest.fn(async () => ({
      state: 'playing',
      positionMs: 0,
      durationMs: 1000,
    })),
  },
}));

let tree: ReturnType<typeof renderer.create> | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

it('updates the displayed chapter from native playback without restarting narration', async () => {
  act(() => {
    tree = renderer.create(
      <TtsScreen
        bookId="book"
        chapterId="first"
        setScreen={jest.fn()}
        startPlaying
      />,
    );
  });
  await act(async () => {
    for (let turn = 0; turn < 30; turn += 1) await Promise.resolve();
  });
  expect(tts.startNarration).toHaveBeenCalledTimes(1);
  jest.mocked(tts.getNarrationChapter).mockImplementation(id =>
    id === 'second'
      ? {
          chapterId: 'second',
          title: 'Chương kế tiếp',
          content: 'Nội dung chương kế tiếp.',
        }
      : undefined,
  );
  const listener = jest.mocked(tts.subscribe).mock.calls.at(-1)![0];
  await act(async () => {
    listener({
      state: 'playing',
      chapterId: 'second',
      segmentStart: 0,
      segmentEnd: 25,
      positionMs: 10,
      durationMs: 1000,
    });
  });
  expect(JSON.stringify(tree!.toJSON())).toContain('Chương kế tiếp');
  expect(tts.startNarration).toHaveBeenCalledTimes(1);
  expect(tts.stop).not.toHaveBeenCalled();
});
