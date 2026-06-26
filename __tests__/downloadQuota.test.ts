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
}));

import {
  getChapterDownloadQuota,
  refundChapterDownloads,
  reserveChapterDownloads,
} from '../src/services/downloadQuota';

describe('download quota', () => {
  beforeEach(() => {
    Object.keys(store).forEach(key => delete store[key]);
    jest.useFakeTimers().setSystemTime(new Date('2026-06-26T03:00:00.000Z'));
  });

  it('limits chapter downloads to 500 per day and defers the rest', async () => {
    const first = await reserveChapterDownloads(320);
    expect(first.allowed).toBe(320);
    expect(first.deferred).toBe(0);
    expect(first.remaining).toBe(180);

    const second = await reserveChapterDownloads(250);
    expect(second.allowed).toBe(180);
    expect(second.deferred).toBe(70);
    expect(second.remaining).toBe(0);
  });

  it('resets quota on the next day', async () => {
    await reserveChapterDownloads(500);

    jest.setSystemTime(new Date('2026-06-27T03:00:00.000Z'));
    const quota = await getChapterDownloadQuota();

    expect(quota.used).toBe(0);
    expect(quota.remaining).toBe(500);
  });

  it('refunds reserved chapters that failed to download', async () => {
    await reserveChapterDownloads(100);
    await refundChapterDownloads(35);

    const quota = await getChapterDownloadQuota();
    expect(quota.used).toBe(65);
    expect(quota.remaining).toBe(435);
  });
});
