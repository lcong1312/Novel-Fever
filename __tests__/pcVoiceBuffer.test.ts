import {NativeModules, DeviceEventEmitter} from 'react-native';
import {jest, expect, it} from '@jest/globals';
import {createSpeechSegments} from '../src/services/progress';

jest.mock('../src/services/storage', () => ({
  getAuthToken: jest.fn(async () => 'buffer-session'),
}));

const flush = async () => {
  for (let i = 0; i < 500; i++) await Promise.resolve();
};
function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => {
    release = resolve;
  });
  return {promise, release};
}

it('buffers local batches in playback order, crosses a chapter offline and refills near its end', async () => {
  const firstClip = gate(),
    nearEnd = gate(),
    reconnect = gate();
  let playingChapter = '1',
    playingEnd = 100,
    failures = 0;
  const player = {
    stop: jest.fn(),
    finishQueue: jest.fn(),
    enqueueAudio: jest.fn(async (..._args: unknown[]) => true),
    getStatus: async () => ({
      state: 'playing',
      chapterId: playingChapter,
      segmentEnd: playingEnd,
    }),
    waitForAudio: async (ms: number) =>
      ms === 500 ? nearEnd.promise : reconnect.promise,
  };
  NativeModules.CitVoice = player;
  const downloaded: string[] = [];
  NativeModules.VoiceBuffer = {
    clear: jest.fn(),
    fetchClip: async (url: string, token: string) => {
      expect(token).toBe('buffer-session');
      expect(url).not.toContain(token);
      const key = url.split('/').pop()!;
      if (key === '1-0') await firstClip.promise;
      if (key === '3-0' && failures++ === 0)
        throw new Error('Network request failed');
      downloaded.push(key);
      return {url: 'file:///' + key, durationMs: 30000};
    },
  };
  const {tts} =
    require('../src/services/tts') as typeof import('../src/services/tts');
  const chapter = (n: number) => ({
    chapterId: String(n),
    content: Array.from(
      {length: n === 1 ? 12 : n === 2 ? 4 : 1},
      (_, i) => 'Đoạn ' + i + ' ' + 'nội dung '.repeat(30) + '.',
    ).join(' '),
  });
  const groups: string[][] = [];
  global.fetch = jest.fn(async (url: unknown, opts: RequestInit) => {
    expect(String(url)).toContain('/tts/jobs/batch');
    expect(opts.headers).toMatchObject({
      Authorization: 'Bearer buffer-session',
    });
    const body = JSON.parse(String(opts.body));
    const id = body.chapter_id;
    const texts: string[] = body.texts;
    const all = createSpeechSegments(chapter(+id).content, 300);
    const keys = texts.map(
      text => id + '-' + all.findIndex(s => s.text === text),
    );
    groups.push(keys);
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: keys.map(key => ({
          id: key,
          status: 'ready',
          audio_url: '/tts/audio/' + key,
        })),
      }),
    };
  }) as unknown as typeof fetch;
  const events = jest.fn();
  const sub = DeviceEventEmitter.addListener('cit-voice-recovery', events);
  const next = jest.fn(async (id: string) =>
    +id < 3 ? chapter(+id + 1) : undefined,
  );
  const starting = tts.startNarration(chapter(1), next);
  await flush();
  expect(groups.map(group => group.length)).toEqual([4, 4]);
  expect(downloaded.length).toBe(7);
  expect(player.enqueueAudio).not.toHaveBeenCalled();
  firstClip.release();
  expect(await starting).toBe(true);
  await flush();
  const expected = [1, 2].flatMap(n =>
    createSpeechSegments(chapter(n).content, 300).map(
      (_, i) => 'file:///' + n + '-' + i,
    ),
  );
  expect(player.enqueueAudio.mock.calls.map(call => call[0])).toEqual(expected);
  expect(next.mock.calls).toEqual([['1']]);
  playingChapter = '2';
  playingEnd = chapter(2).content.length;
  nearEnd.release();
  await flush();
  expect(events).toHaveBeenCalledWith(expect.objectContaining({attempt: 1}));
  expect(player.enqueueAudio).toHaveBeenCalledTimes(expected.length);
  playingChapter = '3';
  playingEnd = chapter(3).content.length;
  reconnect.release();
  await flush();
  expect(player.enqueueAudio.mock.calls.at(-1)?.[0]).toBe('file:///3-0');
  expect(player.finishQueue).toHaveBeenCalledTimes(1);
  sub.remove();
  await tts.stop();
});
