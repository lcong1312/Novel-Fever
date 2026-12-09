import {beforeEach, describe, expect, it, jest} from '@jest/globals';

const store: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(store[key] ?? null)),
  setItem: jest.fn((key: string, value: string) => {
    store[key] = value;
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    delete store[key];
    return Promise.resolve();
  }),
  multiGet: jest.fn((keys: string[]) =>
    Promise.resolve(keys.map(key => [key, store[key] ?? null])),
  ),
  multiSet: jest.fn((pairs: [string, string][]) => {
    pairs.forEach(([key, value]) => {
      store[key] = value;
    });
    return Promise.resolve();
  }),
}));

import {
  getTtsProgress,
  removeTtsProgress,
  saveTtsProgress,
} from '../src/services/storage';

describe('TTS progress storage', () => {
  beforeEach(() => {
    Object.keys(store).forEach(key => delete store[key]);
  });

  it('saves, reads, and removes progress per book chapter', async () => {
    await saveTtsProgress({
      bookId: 'book-1',
      chapterId: 'chapter-1',
      textOffset: 320,
      elapsed: 24,
      updatedAt: '2026-07-07T00:00:00.000Z',
    });

    expect(await getTtsProgress('book-1', 'chapter-1')).toMatchObject({
      textOffset: 320,
      elapsed: 24,
    });

    await removeTtsProgress('book-1', 'chapter-1');
    expect(await getTtsProgress('book-1', 'chapter-1')).toBeUndefined();
  });
});
