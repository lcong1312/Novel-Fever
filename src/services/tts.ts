import {NativeModules, Platform} from 'react-native';
import Tts from 'react-native-tts';

export type TtsState = 'idle' | 'playing' | 'paused';
export type TtsSource = 'online' | 'offline';

let state: TtsState = 'idle';
let rate = 0.5;
let pitch = 1;
let source: TtsSource = 'online';

const nativeTts = Tts as typeof Tts & {
  getInitStatus?: () => Promise<void>;
  requestInstallEngine?: () => void;
};
const onlineTts = NativeModules.OnlineTts as
  | {
      speak: (
        text: string,
        language: string,
        speed: number,
        pitch: number,
      ) => Promise<boolean>;
      stop: () => Promise<boolean>;
    }
  | undefined;

async function ensureReady() {
  if (!nativeTts.getInitStatus) {
    return;
  }
  try {
    await nativeTts.getInitStatus();
  } catch (err) {
    const error = err as {code?: string};
    if (error?.code === 'no_engine') {
      throw new Error('NO_TTS_ENGINE');
    }
    throw err;
  }
}

async function speakOnline(text: string) {
  if (Platform.OS !== 'android' || !onlineTts) {
    nativeTts.requestInstallEngine?.();
    throw new Error(
      'Máy chưa có bộ đọc giọng nói. Hãy cài Speech Services by Google hoặc bật Text-to-speech trong cài đặt Android.',
    );
  }
  await onlineTts.speak(text, 'vi', Math.max(0.5, rate * 2), pitch);
  state = 'playing';
}

export const tts = {
  get state() {
    return state;
  },
  get source() {
    return source;
  },
  setSource(next: TtsSource) {
    source = next;
  },
  async speak(text: string) {
    const readableText = text.replace(/\s+/g, ' ').trim();
    if (!readableText) {
      throw new Error('Chương này chưa có nội dung để nghe.');
    }
    if (source === 'online') {
      await speakOnline(readableText);
      return;
    }

    await ensureReady();
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
    ]);
    await Tts.setDefaultLanguage('vi-VN').catch(() => undefined);
    await Tts.setDefaultRate(rate).catch(() => undefined);
    await Tts.setDefaultPitch(pitch).catch(() => undefined);
    await Promise.resolve(Tts.speak(readableText.slice(0, 30000)));
    state = 'playing';
  },
  async pause() {
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
    ]);
    state = 'paused';
  },
  async resume(text: string) {
    await this.speak(text);
  },
  async stop() {
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
    ]);
    state = 'idle';
  },
  setRate(next: number) {
    rate = next;
    Tts.setDefaultRate(next).catch(() => undefined);
  },
  setPitch(next: number) {
    pitch = next;
    Tts.setDefaultPitch(next).catch(() => undefined);
  },
};
