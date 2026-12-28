import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';

const service = 'com.macthucac.LVC.session';
const marker = '@protected:v1';
// Reuse the old key as an installation marker, never as a new token store.
const key = 'novelfever.macthu.v1.authToken';
let cached: string | undefined;
let pending = Promise.resolve();

// Serialize migration with sign-in and sign-out so a late read cannot restore a session.
function serialize<T>(operation: () => Promise<T>) {
  const result = pending.then(operation);
  pending = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function protect(token: string) {
  const result = await Keychain.setGenericPassword('session', token, {
    service,
    storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  if (!result) throw new Error('Không thể lưu phiên đăng nhập an toàn.');
  await AsyncStorage.setItem(key, marker);
  cached = token;
}

export function storeAuthToken(token: string) {
  return serialize(() => protect(token));
}

export function getAuthToken() {
  return serialize(async () => {
    const value = await AsyncStorage.getItem(key);
    if (!value) return null;
    if (value !== marker) {
      // Replace the old value only after the protected write succeeds.
      await protect(value);
      return value;
    }
    if (cached) return cached;
    const entry = await Keychain.getGenericPassword({service});
    if (!entry) return null;
    cached = entry.password;
    return cached;
  });
}

export function removeAuthToken() {
  return serialize(async () => {
    cached = undefined;
    await AsyncStorage.removeItem(key);
    // With no installation marker, even an old iOS Keychain entry cannot be reused.
    await Keychain.resetGenericPassword({service}).catch(() => undefined);
  });
}
