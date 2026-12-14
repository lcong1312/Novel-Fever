import {NativeModules, DeviceEventEmitter} from 'react-native';
import {jest, expect, it} from '@jest/globals';

it('plays the first complete file, caps the buffer, then resumes an interrupted next chapter in order', async () => {
  let positionMs = 0;
  let queuedSegments = 0;
  let release!: () => void;
  let clockStopped = false;
  const pauseBuffer = new Promise<boolean>(resolve => {release = () => resolve(true);});
  const player = {
    stop: jest.fn(),
    finishQueue: jest.fn(),
    getStatus: async () => ({state: 'playing', durationMs: 60000, positionMs, queuedSegments}),
    waitForAudio: async (ms: number) => {
      if (ms === 1000 && queuedSegments && !clockStopped) {
        clockStopped = true;
        return pauseBuffer;
      }
      return true;
    },
    enqueueAudio: jest.fn(async (..._args: unknown[]) => {queuedSegments++;}),
  };
  // The playing item is excluded from Android's queuedSegments.
  queuedSegments = -1;
  let downloads = 0;
  NativeModules.CitVoice = player;
  NativeModules.VoiceBuffer = {
    clear: jest.fn(),
    fetchClip: async () => {
      downloads++;
      if (downloads >= 3 && downloads <= 8) throw new Error('Network request failed');
      return {url: 'file:///clip-' + downloads, durationMs: 60000};
    },
  };
  const {tts} = require('../src/services/tts') as typeof import('../src/services/tts');
  global.fetch = jest.fn(async () => ({
    ok: true, json: async () => ({success: true, data: {id: 'job', status: 'ready', audio_url: '/audio'}}),
  })) as unknown as typeof fetch;
  const events = jest.fn();
  const subscription = DeviceEventEmitter.addListener('cit-voice-recovery', events);
  const chapter = (n: number) => ({chapterId: String(n), content: 'Một đoạn nghe.'});
  const next = async (id: string) => Number(id) < 3 ? chapter(Number(id) + 1) : undefined;
  await tts.startNarration(chapter(1), next);
  for (let i=0;i<150;i++) await Promise.resolve();
  expect(downloads).toBe(2);
  expect(clockStopped).toBe(true);
  positionMs = 45000;
  release();
  for (let i=0;i<1000;i++) await Promise.resolve();
  expect(player.enqueueAudio.mock.calls.map(call=>call.slice(0,2))).toEqual([
    ['file:///clip-1','1'],['file:///clip-2','2'],['file:///clip-9','3'],
  ]);
  expect(events).toHaveBeenCalledWith(expect.objectContaining({attempt:6}));
  subscription.remove();
  await tts.stop();
});
