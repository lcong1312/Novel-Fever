import Tts from 'react-native-tts';

export type TtsState = 'idle' | 'playing' | 'paused';

let state: TtsState = 'idle';
let rate = 0.5;
let pitch = 1;

export const tts = {
  get state() {
    return state;
  },
  async speak(text: string) {
    await Tts.stop();
    await Tts.setDefaultLanguage('vi-VN').catch(() => undefined);
    await Tts.setDefaultRate(rate);
    await Tts.setDefaultPitch(pitch).catch(() => undefined);
    Tts.speak(text.slice(0, 30000));
    state = 'playing';
  },
  async pause() {
    await Tts.stop();
    state = 'paused';
  },
  async resume(text: string) {
    await this.speak(text);
  },
  async stop() {
    await Tts.stop();
    state = 'idle';
  },
  setRate(next: number) {
    rate = next;
    Tts.setDefaultRate(next);
  },
  setPitch(next: number) {
    pitch = next;
    Tts.setDefaultPitch(next).catch(() => undefined);
  },
};
