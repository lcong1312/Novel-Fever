import {NativeModules, Platform} from 'react-native';
import SherpaOnnx from '@siteed/sherpa-onnx.rn';
import Tts from 'react-native-tts';

export type TtsState = 'idle' | 'playing' | 'paused';
export type TtsSource = 'online' | 'offline' | 'builtIn';

let state: TtsState = 'idle';
let rate = 0.5;
let pitch = 1;
let source: TtsSource = 'online';
let builtInReady = false;

const nativeTts = Tts as typeof Tts & {
  getInitStatus?: () => Promise<void>;
  requestInstallEngine?: () => void;
  requestInstallData?: () => Promise<'success'>;
};
const onlineTts = NativeModules.OnlineTts as
  | {
      prepareBuiltInTtsModel?: () => Promise<{
        modelDir: string;
        modelFile: string;
        tokensFile: string;
        dataDir: string;
      }>;
      getOfflineStatus?: (
        language: string,
      ) => Promise<{
        usable: boolean;
        engine?: string;
        voice?: string;
        language?: string;
        reason?: string;
      }>;
      startPlaybackService?: () => Promise<boolean>;
      stopPlaybackService?: () => Promise<boolean>;
      speak: (
        text: string,
        language: string,
        speed: number,
        pitch: number,
      ) => Promise<boolean>;
      stop: () => Promise<boolean>;
    }
  | undefined;

function startPlaybackService() {
  if (Platform.OS === 'android') {
    onlineTts?.startPlaybackService?.().catch(() => undefined);
  }
}

function stopPlaybackService() {
  if (Platform.OS === 'android') {
    onlineTts?.stopPlaybackService?.().catch(() => undefined);
  }
}

Tts.addEventListener('tts-finish', stopPlaybackService);
Tts.addEventListener('tts-cancel', stopPlaybackService);
Tts.addEventListener('tts-error', stopPlaybackService);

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

  if (Platform.OS === 'android') {
    const offlineStatus = await onlineTts?.getOfflineStatus?.('vi-VN');
    if (offlineStatus && !offlineStatus.usable) {
      nativeTts.requestInstallData?.().catch(() => undefined);
      throw new Error(
        'Máy chưa có giọng đọc tiếng Việt offline dùng được. App sẽ dùng nguồn online; nếu muốn nghe offline hãy cài dữ liệu giọng Việt trong Text-to-speech.',
      );
    }
  }
}

async function speakOnline(text: string) {
  if (Platform.OS !== 'android' || !onlineTts) {
    nativeTts.requestInstallEngine?.();
    throw new Error(
      'Máy chưa có bộ đọc giọng nói. Hãy cài Speech Services by Google hoặc bật Text-to-speech trong cài đặt Android.',
    );
  }
  startPlaybackService();
  await onlineTts.speak(text, 'vi', Math.max(0.5, rate * 2), pitch);
  state = 'playing';
}

async function speakBuiltIn(text: string) {
  if (Platform.OS !== 'android' || !onlineTts?.prepareBuiltInTtsModel) {
    throw new Error('Giọng đọc tích hợp chỉ hỗ trợ Android.');
  }

  const model = await onlineTts.prepareBuiltInTtsModel();
  if (!builtInReady) {
    const result = await SherpaOnnx.TTS.initialize({
      modelDir: model.modelDir,
      ttsModelType: 'vits',
      modelFile: model.modelFile,
      tokensFile: model.tokensFile,
      dataDir: model.dataDir,
      numThreads: 2,
      provider: 'cpu',
      maxNumSentences: 2,
      silenceScale: 0.35,
    });
    if (!result.success) {
      throw new Error(result.error || 'Không khởi tạo được giọng đọc offline tích hợp.');
    }
    builtInReady = true;
  }

  await Promise.all([
    Tts.stop().catch(() => undefined),
    onlineTts.stop().catch(() => undefined),
    SherpaOnnx.TTS.stopSpeech().catch(() => undefined),
  ]);
  startPlaybackService();
  const result = await SherpaOnnx.TTS.generateSpeech(text.slice(0, 5000), {
    speakerId: 0,
    speakingRate: Math.max(0.5, Math.min(2, rate * 2)),
    playAudio: true,
    fileNamePrefix: 'novelfever_tts_',
  });
  if (!result.success) {
    throw new Error('Không tạo được âm thanh từ giọng đọc offline tích hợp.');
  }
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
    if (source === 'builtIn') {
      try {
        await speakBuiltIn(readableText);
      } catch (err) {
        source = 'online';
        await speakOnline(readableText);
      }
      return;
    }

    try {
      await ensureReady();
    } catch (err) {
      if (Platform.OS === 'android') {
        source = 'online';
        await speakOnline(readableText);
        return;
      }
      throw err;
    }
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
      SherpaOnnx.TTS.stopSpeech().catch(() => undefined),
    ]);
    await Tts.setDefaultLanguage('vi-VN').catch(() => undefined);
    await Tts.setDefaultRate(rate).catch(() => undefined);
    await Tts.setDefaultPitch(pitch).catch(() => undefined);
    startPlaybackService();
    await Promise.resolve(Tts.speak(readableText.slice(0, 30000)));
    state = 'playing';
  },
  async pause() {
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
      SherpaOnnx.TTS.stopSpeech().catch(() => undefined),
    ]);
    stopPlaybackService();
    state = 'paused';
  },
  async resume(text: string) {
    await this.speak(text);
  },
  async stop() {
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
      SherpaOnnx.TTS.stopSpeech().catch(() => undefined),
    ]);
    stopPlaybackService();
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
