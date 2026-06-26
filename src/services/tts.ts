import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import Tts from 'react-native-tts';

export type TtsState = 'idle' | 'playing' | 'paused';
export type TtsSource = 'online' | 'offline';
export type TtsMetadata = {
  title?: string;
  subtitle?: string;
  coverUrl?: string;
};

let state: TtsState = 'idle';
let rate = 0.5;
let pitch = 1;
let source: TtsSource = 'online';

const nativeTts = Tts as typeof Tts & {
  getInitStatus?: () => Promise<void>;
  requestInstallEngine?: () => void;
  requestInstallData?: () => Promise<'success'>;
};
const onlineTts = NativeModules.OnlineTts as
  | {
      getOfflineStatus?: (
        language: string,
      ) => Promise<{
        usable: boolean;
        engine?: string;
        voice?: string;
        language?: string;
        reason?: string;
      }>;
      startPlaybackService?: (
        title: string,
        subtitle: string,
        coverUrl: string,
      ) => Promise<boolean>;
      stopPlaybackService?: () => Promise<boolean>;
      isIgnoringBatteryOptimizations?: () => Promise<boolean>;
      openBatteryOptimizationSettings?: () => Promise<boolean>;
      speak: (
        text: string,
        language: string,
        speed: number,
        pitch: number,
        title: string,
        subtitle: string,
        coverUrl: string,
      ) => Promise<boolean>;
      stop: () => Promise<boolean>;
    }
  | undefined;

async function ensureNotificationPermission() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return;
  }
  try {
    await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
  } catch (_err) {
  }
}

function notificationTitle(metadata?: TtsMetadata) {
  return metadata?.title?.trim() || 'Novel Fever đang đọc truyện';
}

function notificationSubtitle(metadata?: TtsMetadata) {
  return metadata?.subtitle?.trim() || 'Chạm để quay lại trình đọc';
}

function notificationCoverUrl(metadata?: TtsMetadata) {
  return metadata?.coverUrl?.trim() || '';
}

function startPlaybackService(metadata?: TtsMetadata) {
  if (Platform.OS === 'android') {
    ensureNotificationPermission()
      .then(() =>
        onlineTts?.startPlaybackService?.(
          notificationTitle(metadata),
          notificationSubtitle(metadata),
          notificationCoverUrl(metadata),
        ),
      )
      .catch(() => undefined);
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

async function speakOnline(text: string, metadata?: TtsMetadata) {
  if (Platform.OS !== 'android' || !onlineTts) {
    nativeTts.requestInstallEngine?.();
    throw new Error(
      'Máy chưa có bộ đọc giọng nói. Hãy cài Speech Services by Google hoặc bật Text-to-speech trong cài đặt Android.',
    );
  }
  startPlaybackService(metadata);
  await onlineTts.speak(
    text,
    'vi',
    Math.max(0.5, rate * 2),
    pitch,
    notificationTitle(metadata),
    notificationSubtitle(metadata),
    notificationCoverUrl(metadata),
  );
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
  async speak(text: string, metadata?: TtsMetadata) {
    const readableText = text.replace(/\s+/g, ' ').trim();
    if (!readableText) {
      throw new Error('Chương này chưa có nội dung để nghe.');
    }
    if (source === 'online') {
      await speakOnline(readableText, metadata);
      return;
    }

    try {
      await ensureReady();
    } catch (err) {
      if (Platform.OS === 'android') {
        source = 'online';
        await speakOnline(readableText, metadata);
        return;
      }
      throw err;
    }
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
    ]);
    await Tts.setDefaultLanguage('vi-VN').catch(() => undefined);
    await Tts.setDefaultRate(rate).catch(() => undefined);
    await Tts.setDefaultPitch(pitch).catch(() => undefined);
    startPlaybackService(metadata);
    await Promise.resolve(Tts.speak(readableText.slice(0, 30000)));
    state = 'playing';
  },
  async pause() {
    await Promise.all([
      Tts.stop().catch(() => undefined),
      onlineTts?.stop?.().catch(() => undefined),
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
  async isBatteryOptimizationDisabled() {
    if (Platform.OS !== 'android') {
      return true;
    }
    return onlineTts?.isIgnoringBatteryOptimizations?.() ?? false;
  },
  async openBackgroundPlaybackSettings() {
    if (Platform.OS !== 'android') {
      return false;
    }
    return onlineTts?.openBatteryOptimizationSettings?.() ?? false;
  },
};
