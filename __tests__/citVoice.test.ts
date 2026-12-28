import {DeviceEventEmitter, NativeModules} from 'react-native';
import {jest, beforeEach, it, expect} from '@jest/globals';
import {createSpeechSegments} from '../src/services/progress';
import {getAuthToken} from '../src/services/storage';

jest.mock('../src/services/storage', () => ({
  getAuthToken: jest.fn(async () => 'test-session'),
}));

const player = {
  stop: jest.fn(async () => true),
  enqueueAudio: jest.fn(async (..._args: unknown[]) => true),
  finishQueue: jest.fn(async () => true),
  getStatus: jest.fn(async () => ({
    state: 'playing',
    chapterId: 'next',
    segmentEnd: 1000,
  })),
  waitForAudio: jest.fn(async (_milliseconds: number) => true),
  pause: jest.fn(async () => true),
  resume: jest.fn(async () => true),
  setPlayback: jest.fn(),
};
NativeModules.CitVoice = player;
const {tts} =
  require('../src/services/tts') as typeof import('../src/services/tts');
const readyResponse = () => ({
  ok: true,
  json: async () => ({
    success: true,
    data: {id: 'audio', status: 'ready', audio_url: '/tts/audio/audio'},
  }),
});
const chapter = {
  chapterId: 'current',
  content: Array.from(
    {length: 12},
    (_, index) =>
      `Đoạn thứ ${index}. ${'Nội dung câu chuyện tiếp tục. '.repeat(10)}`,
  ).join(' '),
};
const nextChapter = {chapterId: 'next', content: 'Nội dung chương kế tiếp.'};
const flushPromises = async () => {
  for (let turn = 0; turn < 500; turn += 1) await Promise.resolve();
};
beforeEach(async () => {
  await tts.stop();
  tts.setVoice('test-voice');
  jest.clearAllMocks();
  global.fetch = jest.fn(async () =>
    readyResponse(),
  ) as unknown as typeof fetch;
});

it('generates every segment and the following chapter without waiting for playback completion', async () => {
  const next = jest.fn(async (id: string) =>
    id === 'current' ? nextChapter : undefined,
  );
  expect(await tts.startNarration(chapter, next)).toBe(true);
  await flushPromises();
  const segments = createSpeechSegments(chapter.content, 300);
  expect(segments.length).toBeGreaterThan(3);
  expect(player.enqueueAudio).toHaveBeenCalledTimes(segments.length + 1);
  expect(player.enqueueAudio.mock.calls.map(call => call[1])).toEqual([
    ...segments.map(() => 'current'),
    'next',
  ]);
  expect(global.fetch).toHaveBeenCalledTimes(segments.length + 1);
  expect(jest.mocked(global.fetch).mock.calls[0][1]?.headers).toMatchObject({
    Authorization: 'Bearer test-session',
  });
  expect(player.enqueueAudio.mock.calls[0].at(-1)).toBe('test-session');
  expect(player.stop).toHaveBeenCalledTimes(1);
  expect(player.finishQueue).toHaveBeenCalledTimes(1);
  expect(tts.getNarrationChapter('next')?.content).toBe(nextChapter.content);
});

it('recovers voice generation after a connection failure without resetting the queue', async () => {
  jest
    .mocked(global.fetch)
    .mockRejectedValueOnce(new TypeError('Network request failed'));
  expect(await tts.startNarration(nextChapter, async () => undefined)).toBe(
    true,
  );
  await flushPromises();
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(player.enqueueAudio).toHaveBeenCalledTimes(1);
  expect(player.stop).toHaveBeenCalledTimes(1);
});

it('retries polling the same voice job instead of submitting it again', async () => {
  jest
    .mocked(global.fetch)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {id: 'pending-job', status: 'queued'},
      }),
    } as Response)
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockResolvedValueOnce(readyResponse() as Response);
  expect(await tts.startNarration(nextChapter, async () => undefined)).toBe(
    true,
  );
  await flushPromises();
  const calls = jest.mocked(global.fetch).mock.calls;
  expect(calls[1][1]?.headers).toMatchObject({
    Authorization: 'Bearer test-session',
  });
  expect(calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1);
  expect(calls.slice(1).map(call => call[0])).toEqual([
    expect.stringContaining('/tts/jobs/pending-job'),
    expect.stringContaining('/tts/jobs/pending-job'),
  ]);
});

it('refuses anonymous synthesis locally and never retries a revoked activation', async () => {
  const denied = jest.fn();
  const subscription = tts.subscribeAccessDenied(denied);
  jest.mocked(getAuthToken).mockResolvedValueOnce(null);
  await expect(tts.checkAccess()).rejects.toMatchObject({status: 401});
  expect(global.fetch).not.toHaveBeenCalled();
  expect(denied).toHaveBeenCalledWith(401);
  jest.mocked(global.fetch).mockResolvedValueOnce({
    ok: false,
    status: 403,
    json: async () => ({success: false}),
  } as Response);
  await expect(
    tts.startNarration(nextChapter, async () => undefined),
  ).rejects.toThrow('8434333196');
  expect(denied).toHaveBeenCalledWith(403);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(player.enqueueAudio).not.toHaveBeenCalled();
  subscription.remove();
});

it('retries loading the following chapter while retaining generated audio', async () => {
  const next = jest
    .fn(async () => undefined)
    .mockRejectedValueOnce(new TypeError('Network request failed'));
  await tts.startNarration(nextChapter, next);
  await flushPromises();
  expect(next).toHaveBeenCalledTimes(2);
  expect(player.enqueueAudio).toHaveBeenCalledTimes(1);
  expect(player.finishQueue).toHaveBeenCalledTimes(1);
});

it('reports failure only after all five generation retries are exhausted', async () => {
  jest
    .mocked(global.fetch)
    .mockRejectedValue(new TypeError('Network request failed'));
  await expect(
    tts.startNarration(nextChapter, async () => undefined),
  ).rejects.toThrow('5 lần');
  expect(global.fetch).toHaveBeenCalledTimes(6);
  expect(player.enqueueAudio).not.toHaveBeenCalled();
});

it('cancels a scheduled network retry when listening is stopped', async () => {
  jest
    .mocked(global.fetch)
    .mockRejectedValueOnce(new TypeError('Network request failed'));
  player.waitForAudio.mockImplementationOnce(
    () => new Promise<boolean>(() => {}),
  );
  const starting = tts.startNarration(nextChapter, async () => undefined);
  await flushPromises();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  await tts.stop();
  expect(await starting).toBe(false);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('cancels generation after native playback exhausts its recovery attempts', async () => {
  let finishRequest!: (value: Response) => void;
  jest.mocked(global.fetch).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishRequest = resolve;
      }),
  );
  const subscription = tts.subscribe(() => {});
  const starting = tts.startNarration(nextChapter, async () => undefined);
  await flushPromises();
  DeviceEventEmitter.emit('cit-voice-playback', {
    state: 'error',
    positionMs: 1000,
    durationMs: 2000,
  });
  finishRequest(readyResponse() as Response);
  expect(await starting).toBe(false);
  expect(player.enqueueAudio).not.toHaveBeenCalled();
  subscription.remove();
});

it('buffers two generated segments before starting and cancels an obsolete session', async () => {
  let resolveSecond!: (value: Response) => void;
  const fetchMock = jest.mocked(global.fetch);
  fetchMock.mockResolvedValueOnce(readyResponse() as Response);
  fetchMock.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveSecond = resolve;
      }),
  );
  const starting = tts.startNarration(chapter, async () => undefined);
  await flushPromises();
  expect(player.enqueueAudio).not.toHaveBeenCalled();
  await tts.stop();
  resolveSecond(readyResponse() as Response);
  expect(await starting).toBe(false);
  expect(player.enqueueAudio).not.toHaveBeenCalled();
});

it('retains the native audio queue during pause and resume', async () => {
  await tts.startNarration(chapter, async () => undefined);
  await flushPromises();
  const requests = jest.mocked(global.fetch).mock.calls.length;
  await tts.pause();
  await tts.resume();
  expect(global.fetch).toHaveBeenCalledTimes(requests);
  expect(player.stop).toHaveBeenCalledTimes(1);
  expect(tts.state).toBe('playing');
});

it('starts from the requested segment and reports synthesis failure after buffered playback starts', async () => {
  const segments = createSpeechSegments(chapter.content, 300);
  const listener = jest.fn();
  const subscription = tts.subscribeGenerationErrors(listener);
  jest
    .mocked(global.fetch)
    .mockResolvedValueOnce(readyResponse() as Response)
    .mockResolvedValueOnce(readyResponse() as Response)
    .mockRejectedValueOnce(new Error('Generation failed'));
  await tts.startNarration(chapter, async () => undefined, segments[2].start);
  await flushPromises();
  expect(player.enqueueAudio.mock.calls[0][2]).toBe(segments[2].start);
  expect(listener).toHaveBeenCalledWith(
    expect.objectContaining({message: 'Generation failed'}),
  );
  expect(player.finishQueue).toHaveBeenCalledTimes(1);
  subscription.remove();
});

it('waits for playback to approach the following chapter end before extending again', async () => {
  let releaseWait!: () => void;
  player.getStatus.mockResolvedValueOnce({
    state: 'playing',
    chapterId: 'current',
    segmentEnd: 0,
  });
  player.waitForAudio.mockImplementation(async milliseconds => {
    if (milliseconds !== 500) return true;
    return new Promise<boolean>(resolve => {
      releaseWait = () => resolve(true);
    });
  });
  const next = jest.fn(async (id: string) =>
    id === 'current' ? nextChapter : undefined,
  );
  await tts.startNarration(chapter, next);
  await flushPromises();
  expect(next.mock.calls.map(call => call[0])).toEqual(['current']);
  releaseWait();
  await flushPromises();
  expect(next.mock.calls.map(call => call[0])).toEqual(['current', 'next']);
  player.waitForAudio.mockImplementation(async () => true);
});
