import {beforeEach, expect, it, jest} from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import {
  getAuthToken,
  removeAuthToken,
  storeAuthToken,
} from '../src/services/sessionToken';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const key = 'novelfever.macthu.v1.authToken';

beforeEach(async () => {
  await removeAuthToken();
  jest.clearAllMocks();
});

it('migrates an old login once and keeps the bearer token out of AsyncStorage', async () => {
  await AsyncStorage.setItem(key, 'old-login');
  expect(await Promise.all([getAuthToken(), getAuthToken()])).toEqual([
    'old-login',
    'old-login',
  ]);
  expect(Keychain.setGenericPassword).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem(key)).not.toContain('old-login');
  await storeAuthToken('next-login');
  expect(await getAuthToken()).toBe('next-login');
  expect(await AsyncStorage.getItem(key)).not.toContain('next-login');
  await removeAuthToken();
  expect(await getAuthToken()).toBeNull();
  expect(await AsyncStorage.getItem(key)).toBeNull();
  expect(Keychain.resetGenericPassword).toHaveBeenCalledTimes(1);
});

it('does not lose the old login if migration fails, or fall back to saving new tokens in plaintext', async () => {
  await AsyncStorage.setItem(key, 'previous');
  jest.mocked(Keychain.setGenericPassword).mockResolvedValueOnce(false);
  await expect(getAuthToken()).rejects.toThrow();
  expect(await AsyncStorage.getItem(key)).toBe('previous');
  await removeAuthToken();
  jest.mocked(Keychain.setGenericPassword).mockResolvedValueOnce(false);
  await expect(storeAuthToken('new-login')).rejects.toThrow();
  expect(await AsyncStorage.getItem(key)).toBeNull();
});

it('does not restore a migrated token after concurrent logout', async () => {
  await AsyncStorage.setItem(key, 'old');
  await Promise.all([getAuthToken(), removeAuthToken()]);
  expect(await getAuthToken()).toBeNull();
  expect(await Keychain.getGenericPassword()).toBe(false);
});

it('loads a protected session on cold start and ignores credentials without the app marker', async () => {
  await storeAuthToken('saved');
  const marker = await AsyncStorage.getItem(key);
  await removeAuthToken();
  await Keychain.setGenericPassword('session', 'saved', {
    service: 'com.macthucac.LVC.session',
  });
  expect(await getAuthToken()).toBeNull();
  await AsyncStorage.setItem(key, marker!);
  expect(await getAuthToken()).toBe('saved');
});
