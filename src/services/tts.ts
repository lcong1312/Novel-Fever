import {
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import {API_CONFIG, VOICE_ACTIVATION_ZALO} from '../config';
import {getAuthToken} from './storage';
import {createSpeechSegments} from './progress';
import {
  isRetryableNetworkError,
  NetworkHttpError,
  retryNetwork,
  throwIfAborted,
} from './networkRetry';

export type TtsState = 'idle' | 'playing' | 'paused';
export type CitVoice = {id: string; name: string; description?: string};
export type TtsMetadata = {
  chapterId?: string;
  title?: string;
  subtitle?: string;
  coverUrl?: string;
};
type PlaybackStatus = {
  state: TtsState | 'completed' | 'loading' | 'error';
  positionMs: number;
  durationMs: number;
  chapterId?: string;
  segmentStart?: number;
  segmentEnd?: number;
  queuedSegments?: number;
  sleepMinutes?: number;
  sleepSecondsLeft?: number;
  sleepExpired?: boolean;
  errorMessage?: string;
};
export type VoiceRecovery = {
  stage: string;
  attempt: number;
  maxRetries: number;
};
export type NarrationChapter = TtsMetadata & {
  chapterId: string;
  content: string;
};
type VoiceJob = {
  id: string;
  status: string;
  audio_url?: string;
  message?: string;
};
const player = NativeModules.CitVoice;
const voiceBuffer = NativeModules.VoiceBuffer;
export const activationMessage = `Hãy liên hệ Zalo ${VOICE_ACTIVATION_ZALO} để kích hoạt tài khoản.`;
const loginMessage = 'Vui lòng đăng nhập để nghe truyện.';

function voiceError(message: string, status: number, signal?: AbortSignal) {
  if (!signal?.aborted && (status === 401 || status === 403)) {
    DeviceEventEmitter.emit('cit-voice-access-denied', status);
  }
  if (status === 401) return new NetworkHttpError(loginMessage, status);
  if (status === 403) return new NetworkHttpError(activationMessage, status);
  return new NetworkHttpError(message, status);
}

async function voiceToken(signal?: AbortSignal) {
  const token = await getAuthToken();
  throwIfAborted(signal);
  if (!token) throw voiceError(loginMessage, 401, signal);
  return token;
}
let state: TtsState = 'idle';
let rate = 0.5,
  pitch = 1,
  voiceId = '',
  generation = 0,
  preparing = false;
let narrationController: AbortController | undefined;
const narrationChapters = new Map<string, NarrationChapter>();

function clearNarration() {
  narrationController?.abort();
  narrationController = undefined;
  narrationChapters.clear();
}

async function waitForNetwork(milliseconds: number, signal?: AbortSignal) {
  while (milliseconds > 0) {
    throwIfAborted(signal);
    const duration = Math.min(1000, milliseconds);
    await new Promise<void>((resolve, reject) => {
      const cancel = () =>
        reject(
          Object.assign(new Error('Đã dừng tải giọng đọc.'), {
            name: 'AbortError',
          }),
        );
      signal?.addEventListener('abort', cancel, {once: true});
      const wait = player?.waitForAudio
        ? player.waitForAudio(duration)
        : new Promise<void>(done => setTimeout(done, duration));
      Promise.resolve(wait).then(
        () => {
          signal?.removeEventListener('abort', cancel);
          resolve();
        },
        error => {
          signal?.removeEventListener('abort', cancel);
          reject(error);
        },
      );
      if (signal?.aborted) cancel();
    });
    milliseconds -= duration;
  }
  throwIfAborted(signal);
}
function emitRecovery(stage: string, attempt: number) {
  DeviceEventEmitter.emit('cit-voice-recovery', {
    stage,
    attempt,
    maxRetries: 5,
  } satisfies VoiceRecovery);
}
function retryVoiceNetwork<T>(
  operation: () => Promise<T>,
  stage: string,
  signal?: AbortSignal,
) {
  return retryNetwork(operation, {
    signal,
    keepWaiting: Boolean(voiceBuffer),
    wait: waitForNetwork,
    onRetry: attempt => {
      if (!signal?.aborted) emitRecovery(stage, attempt);
    },
    onSettled: () => {
      if (!signal?.aborted) emitRecovery(stage, 0);
    },
  });
}
function checkPlaybackStatus(status: PlaybackStatus) {
  if (status.state === 'error') {
    narrationController?.abort();
    state = 'idle';
  }
  return status;
}

async function request<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const token = await voiceToken(signal);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel);
  if (signal?.aborted) {
    controller.abort();
  }
  const timeout = setTimeout(cancel, 20000);
  try {
    const response = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const value = await response.json().catch(() => undefined);
    if (!value && response.ok)
      throw new NetworkHttpError('Phản hồi giọng đọc bị gián đoạn.', 502);
    if (!response.ok || !value.success) {
      throw voiceError(
        value?.message || 'Không kết nối được dịch vụ giọng đọc CIT.',
        response.ok ? 400 : response.status,
        signal,
      );
    }
    return value.data as T;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
// Attach rejection handlers as soon as speculative work starts. Errors are
// delivered at their playback position, even if a later clip finishes first.
function settle<T>(work: Promise<T>) {
  return work.then(
    value => ({ok: true as const, value}),
    error => ({ok: false as const, error}),
  );
}

async function audio(
  text: string,
  metadata: TtsMetadata,
  selectedVoice: string,
  signal?: AbortSignal,
  submitted?: VoiceJob,
) {
  if (!metadata.chapterId) {
    throw new Error('Không xác định được chương cần nghe.');
  }
  let job = submitted;
  let started = Date.now();
  return retryVoiceNetwork(
    async () => {
      if (!job) {
        job = await request<VoiceJob>(
          '/tts/jobs',
          {
            chapter_id: metadata.chapterId,
            text,
            voice_id: selectedVoice || undefined,
            audio_format: voiceBuffer ? 'aac' : undefined,
          },
          signal,
        );
        started = Date.now();
      }
      while (job.status !== 'ready') {
        if (signal?.aborted) {
          throw new Error('Đã dừng tạo giọng.');
        }
        if (job.status === 'failed') {
          const error = new Error(
            job.message || 'CIT không tạo được giọng đọc.',
          );
          if (isRetryableNetworkError(error)) job = undefined;
          throw error;
        }
        if (Date.now() - started > 180000) {
          job = undefined;
          throw new NetworkHttpError('Dịch vụ giọng đọc chưa sẵn sàng.', 503);
        }
        // A native timer also resolves while Android has paused foreground JS timers.
        if (player?.waitForAudio) {
          await player.waitForAudio(700);
        } else {
          await new Promise<void>(resolve => setTimeout(resolve, 700));
        }
        try {
          job = await request<VoiceJob>(
            `/tts/jobs/${job.id}`,
            undefined,
            signal,
          );
        } catch (error) {
          if (error instanceof NetworkHttpError && error.status === 404) {
            job = undefined;
            throw new NetworkHttpError(
              'Phiên tạo giọng đã hết hạn sau khi mất kết nối.',
              503,
            );
          }
          throw error;
        }
      }
      if (!job.audio_url?.startsWith('/tts/audio/')) {
        throw new Error('Đường dẫn âm thanh không hợp lệ.');
      }
      const url = `${API_CONFIG.baseUrl}${job.audio_url}`;
      if (!voiceBuffer) return {url, durationMs: 0};
      const token = await voiceToken(signal);
      try {
        return (await voiceBuffer.fetchClip(url, token)) as {
          url: string;
          durationMs: number;
        };
      } catch (error) {
        const code = Number(
          (error as {code?: string}).code?.replace('HTTP_', ''),
        );
        if (code === 404) job = undefined;
        if (code)
          throw voiceError(
            'Không tải được đoạn nghe.',
            code === 404 || code === 416 ? 503 : code,
            signal,
          );
        throw error;
      }
    },
    'generation',
    signal,
  );
}

export const tts = {
  async checkAccess(signal?: AbortSignal) {
    const access = await request<{isactive: boolean}>(
      '/tts/access',
      undefined,
      signal,
    );
    if (access?.isactive !== true) throw voiceError(activationMessage, 403);
  },
  subscribeAccessDenied(listener: (status: 401 | 403) => void) {
    return DeviceEventEmitter.addListener('cit-voice-access-denied', listener);
  },
  retryChapter<T>(operation: () => Promise<T>, signal?: AbortSignal) {
    return retryVoiceNetwork(operation, 'chapter', signal);
  },
  subscribeRecovery(listener: (status: VoiceRecovery) => void) {
    return DeviceEventEmitter.addListener('cit-voice-recovery', listener);
  },
  getNarrationChapter(chapterId: string) {
    return narrationChapters.get(chapterId);
  },
  async startNarration(
    firstChapter: NarrationChapter,
    loadNext: (chapterId: string) => Promise<NarrationChapter | undefined>,
    startOffset = 0,
  ) {
    if (!player?.enqueueAudio) {
      throw new Error(
        'Cần cập nhật bản debug để dùng hàng đợi âm thanh liên tục.',
      );
    }
    await this.stop();
    clearNarration();
    const serial = ++generation;
    const controller = new AbortController();
    narrationController = controller;
    const selectedVoice = voiceId;
    preparing = true;
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
    }
    if (controller.signal.aborted) return false;
    let started = false;
    const initial: Array<{
      url: string;
      chapter: NarrationChapter;
      start: number;
      end: number;
    }> = [];
    let resolveStart!: (value: boolean) => void;
    let rejectStart!: (error: unknown) => void;
    const ready = new Promise<boolean>((resolve, reject) => {
      resolveStart = resolve;
      rejectStart = reject;
    });
    const enqueue = async (item: (typeof initial)[number]) => {
      if (controller.signal.aborted) return;
      await player.enqueueAudio(
        item.url,
        item.chapter.chapterId,
        item.start,
        item.end,
        item.chapter.title || 'Đang đọc truyện',
        item.chapter.subtitle || 'Mặc Thư Các',
        item.chapter.coverUrl || '',
        voiceBuffer ? null : await voiceToken(controller.signal),
      );
    };
    const flushInitial = async () => {
      for (const item of initial.splice(0)) await enqueue(item);
      if (!controller.signal.aborted) {
        started = true;
        preparing = false;
        state = 'playing';
        resolveStart(true);
      }
    };
    const waitUntilNearEnd = async (chapter: NarrationChapter) => {
      const length = chapter.content.replace(/\s+/g, ' ').trim().length;
      while (!controller.signal.aborted) {
        const status: PlaybackStatus = await player.getStatus();
        if (
          status.chapterId === chapter.chapterId &&
          ((status.segmentEnd || 0) >= length * 0.65 ||
            status.state === 'completed')
        )
          return;
        if (status.state === 'error')
          throw new Error('Không phát được hàng đợi âm thanh.');
        await player.waitForAudio(500);
      }
    };
    void (async () => {
      try {
        let chapter: NarrationChapter | undefined = firstChapter;
        let chapterNumber = 0;
        let lastRequestAt = 0;

        while (chapter && !controller.signal.aborted) {
          narrationChapters.set(chapter.chapterId, chapter);
          const segments = createSpeechSegments(chapter.content, 300).filter(
            segment => chapterNumber > 0 || segment.end > startOffset,
          );
          if (voiceBuffer) {
            // Two batches in flight: while Android downloads the first, the GPU
            // can already synthesize the second. Only the ordered consumer enqueues.
            const launch = async (offset: number) => {
              const group = segments.slice(offset, offset + 4);
              const current = chapter!;
              const jobs = await retryVoiceNetwork(
                () =>
                  request<VoiceJob[]>(
                    '/tts/jobs/batch',
                    {
                      chapter_id: current.chapterId,
                      voice_id: selectedVoice || undefined,
                      audio_format: 'aac',
                      texts: group.map(segment => segment.text),
                    },
                    controller.signal,
                  ),
                'generation',
                controller.signal,
              );
              if (jobs.length !== group.length)
                throw new Error('Máy chủ trả thiếu đoạn nghe.');
              return group.map((segment, index) =>
                settle(
                  audio(
                    segment.text,
                    current,
                    selectedVoice,
                    controller.signal,
                    jobs[index],
                  ).then(({url}) => ({
                    url,
                    chapter: current,
                    start: segment.start,
                    end: segment.end,
                  })),
                ),
              );
            };
            const pending = [];
            let offset = 0;
            while (offset < segments.length || pending.length) {
              throwIfAborted(controller.signal);
              while (offset < segments.length && pending.length < 2) {
                pending.push(settle(launch(offset)));
                offset += 4;
              }
              const group = await pending.shift()!;
              if (!group.ok) throw group.error;
              for (const clip of group.value) {
                const item = await clip;
                if (!item.ok) throw item.error;
                throwIfAborted(controller.signal);
                if (!started) {
                  initial.push(item.value);
                  await flushInitial();
                } else await enqueue(item.value);
              }
            }
          } else
            for (const segment of segments) {
              // Cached jobs can resolve instantly; stay below the API's 60/minute limit.
              const delay = 1100 - (Date.now() - lastRequestAt);
              if (delay > 0) await player.waitForAudio(delay);
              if (controller.signal.aborted) break;
              lastRequestAt = Date.now();
              const {url} = await audio(
                segment.text,
                chapter,
                selectedVoice,
                controller.signal,
              );
              if (controller.signal.aborted) break;
              const item = {
                url,
                chapter,
                start: segment.start,
                end: segment.end,
              };
              if (!started) {
                initial.push(item);
                // Start with two generated segments rather than an empty buffer.
                if (initial.length >= 2) await flushInitial();
              } else await enqueue(item);
            }
          if (controller.signal.aborted) break;
          if (!started && initial.length) await flushInitial();
          // Generate the whole current and following chapter; extend again when
          // playback approaches the end of that following chapter.
          if (chapterNumber > 0) await waitUntilNearEnd(chapter);
          if (controller.signal.aborted) break;
          const finishedChapterId: string = chapter.chapterId;
          chapter = await retryVoiceNetwork(
            () => loadNext(finishedChapterId),
            'chapter',
            controller.signal,
          );
          chapterNumber += 1;
        }
        if (!controller.signal.aborted) {
          await player.finishQueue();
          if (!started) resolveStart(false);
        } else resolveStart(false);
      } catch (error) {
        const cancelled = controller.signal.aborted || serial !== generation;
        controller.abort();
        if (cancelled) resolveStart(false);
        else if (!started) rejectStart(error);
        else {
          await player.finishQueue();
          DeviceEventEmitter.emit('cit-voice-generation-error', error);
        }
      } finally {
        if (serial === generation) preparing = false;
      }
    })();
    return ready;
  },
  subscribeGenerationErrors(listener: (error: Error) => void) {
    return DeviceEventEmitter.addListener(
      'cit-voice-generation-error',
      listener,
    );
  },
  subscribe(listener: (status: PlaybackStatus) => void) {
    return DeviceEventEmitter.addListener(
      'cit-voice-playback',
      (status: PlaybackStatus) => listener(checkPlaybackStatus(status)),
    );
  },
  get state() {
    return state;
  },
  get preparing() {
    return preparing;
  },
  get voiceId() {
    return voiceId;
  },
  setVoice(id: string) {
    voiceId = id;
    clearNarration();
  },
  async getVoices() {
    const storage =
      require('@react-native-async-storage/async-storage').default;
    const key = 'cit-pc-voices-v1';
    const refresh = async () => {
      const {voices} = await request<{voices: CitVoice[]}>('/tts/voices');
      await storage.setItem(key, JSON.stringify(voices));
      return voices;
    };
    const cached = await storage.getItem(key);
    if (cached) {
      void refresh().catch(() => undefined);
      try {
        return JSON.parse(cached) as CitVoice[];
      } catch {}
    }
    return refresh();
  },
  async setSleepTimer(minutes: number) {
    await player.setSleepTimer(minutes);
  },
  async getStatus(): Promise<PlaybackStatus> {
    const result: PlaybackStatus = (await player?.getStatus()) || {
      state: 'idle',
      positionMs: 0,
      durationMs: 0,
    };
    if (preparing && result.state !== 'paused')
      return {...result, state: 'loading'};
    if (
      result.state === 'paused' ||
      result.state === 'playing' ||
      result.state === 'idle'
    ) {
      state = result.state;
    }
    return checkPlaybackStatus(result);
  },
  async pause() {
    if (preparing) {
      await this.stop();
      return;
    }
    await player?.pause();
    state = 'paused';
  },
  async resume() {
    const resumed = await player?.resume();
    if (resumed) {
      state = 'playing';
    }
    return Boolean(resumed);
  },
  async stop() {
    ++generation;
    clearNarration();
    preparing = false;
    await player?.stop();
    voiceBuffer?.clear();
    state = 'idle';
    emitRecovery('all', 0);
  },
  setRate(next: number) {
    rate = next;
    player?.setPlayback(rate * 2, pitch);
  },
  setPitch(next: number) {
    pitch = next;
    player?.setPlayback(rate * 2, pitch);
  },
  async isBatteryOptimizationDisabled() {
    return (
      Platform.OS !== 'android' ||
      (await player?.isIgnoringBatteryOptimizations()) ||
      false
    );
  },
  async openBackgroundPlaybackSettings() {
    return player?.openBatteryOptimizationSettings() || false;
  },
};
