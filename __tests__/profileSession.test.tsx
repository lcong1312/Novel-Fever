import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import {Modal, Pressable, ScrollView, Text, TextInput} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import renderer, {act} from 'react-test-renderer';
import {LoginScreen} from '../src/screen/LoginScreen';
import {ProfileScreen} from '../src/screen/ProfileScreen';
import {VoiceAccess} from '../src/screen/VoiceAccess';
import {VoiceActivationProvider} from '../src/screen/VoiceActivation';
import {
  getAuthToken,
  getCurrentUser,
  saveSession,
} from '../src/services/storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: jest.fn()}),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));

const originalFetch = global.fetch;
const cached = {id: '1', name: 'Reader'};
const fetchMock = jest.fn<typeof fetch>();
let tree: ReturnType<typeof renderer.create>;
beforeEach(async () => {
  await AsyncStorage.clear();
  global.fetch = fetchMock.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  act(() => tree.unmount());
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

async function profile() {
  const setScreen = jest.fn();
  await act(async () => {
    tree = renderer.create(<ProfileScreen setScreen={setScreen} />);
  });
  return setScreen;
}
function response(status: number, data?: object) {
  return {
    status,
    ok: status === 200,
    json: async () => ({success: status === 200, data}),
  } as Response;
}

it('uses the session returned by registration and stores only display fields in the profile cache', async () => {
  const navigate = jest.fn();
  const email = 'reader@example.invalid';
  fetchMock.mockResolvedValueOnce(
    response(200, {
      token: 'issued-once',
      user: {...cached, email, phone: '123456789', isactive: false},
    }),
  );
  await act(async () => {
    tree = renderer.create(<LoginScreen setScreen={navigate} />);
  });
  const button = (label: string) =>
    tree.root
      .findAllByType(Pressable)
      .find(item =>
        item.findAllByType(Text).some(child => child.props.children === label),
      )!;
  act(() => {
    button('Chưa có tài khoản? Đăng ký').props.onPress();
    const [username, password] = tree.root.findAllByType(TextInput);
    username.props.onChangeText(email);
    password.props.onChangeText('Reader password');
  });
  await act(async () => {
    await button('Đăng ký').props.onPress();
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toEqual(
    expect.stringContaining('/auth/register'),
  );
  expect(await getAuthToken()).toBe('issued-once');
  const profileCache = await getCurrentUser();
  expect(profileCache).toMatchObject({...cached, isactive: false});
  expect(profileCache).not.toHaveProperty('email');
  expect(profileCache).not.toHaveProperty('phone');
  expect(navigate).toHaveBeenCalledWith({name: 'library'});
});

it('offers EPUB import, session management and logout inside the account page', async () => {
  await saveSession('current-session', cached);
  fetchMock
    .mockResolvedValueOnce(response(200, {...cached, isactive: true}))
    .mockResolvedValueOnce(response(200));
  const navigate = await profile();
  const actions = tree.root.findByType(ScrollView).findAllByType(Pressable);
  expect(actions.map(item => item.props.accessibilityLabel)).toEqual([
    'Import EPUB',
    'Phiên đăng nhập',
    'Đăng xuất',
  ]);
  act(() => {
    actions[1].props.onPress();
  });
  expect(navigate).toHaveBeenCalledWith({name: 'loginSessions'});
  expect(await getAuthToken()).toBe('current-session');
  await act(async () => {
    actions[2].props.onPress();
  });
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringContaining('/auth/logout'),
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({
        Authorization: 'Bearer current-session',
      }),
    }),
  );
  expect(await getAuthToken()).toBeNull();
  expect(await getCurrentUser()).toBeUndefined();
  expect(tree.root.findByType(LoginScreen)).toBeDefined();
});

it('opens the EPUB list only from a verified administrator profile', async () => {
  await saveSession('valid', cached);
  fetchMock.mockResolvedValueOnce(
    response(200, {...cached, role: 1, isactive: false}),
  );
  const navigate = await profile();
  const button = tree.root
    .findAllByType(Pressable)
    .find(item => item.props.accessibilityLabel === 'Danh sách EPUB');
  act(() => {
    button!.props.onPress();
  });
  expect(navigate).toHaveBeenCalledWith({name: 'epubList'});
});

it.each([0, 2, '1', true])(
  'hides the EPUB list when role is %p',
  async role => {
    await saveSession('valid', cached);
    fetchMock.mockResolvedValueOnce(
      response(200, {...cached, role, isactive: true}),
    );
    await profile();
    expect(
      tree.root.findAllByProps({accessibilityLabel: 'Danh sách EPUB'}),
    ).toHaveLength(0);
  },
);

it.each([null, 'expired'])(
  'does not show a saved name as a login for token %s',
  async token => {
    await saveSession(token || undefined, cached);
    fetchMock.mockResolvedValueOnce(response(401));
    await profile();
    expect(fetchMock).toHaveBeenCalledTimes(token ? 1 : 0);
    expect(tree.root.findByType(LoginScreen)).toBeDefined();
    expect(await getAuthToken()).toBeNull();
    expect(await getCurrentUser()).toBeUndefined();
  },
);

it('keeps the stored session on an account service outage', async () => {
  await saveSession('valid', cached);
  await AsyncStorage.setItem(
    'novelfever.macthu.v1.currentUser',
    JSON.stringify({...cached, role: 1}),
  );
  fetchMock.mockResolvedValueOnce(response(503));
  await profile();
  expect(
    tree.root.findAllByProps({accessibilityLabel: 'Danh sách EPUB'}),
  ).toHaveLength(0);
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).toContain(
    'Chưa kiểm tra được phiên đăng nhập',
  );
  expect(await getAuthToken()).toBe('valid');
});

it.each([false, true])(
  'uses the same pre-upgrade login for profile and listening (active %s)',
  async isactive => {
    // Original APK saved a user without isactive alongside a separate token.
    await AsyncStorage.multiSet([
      ['novelfever.macthu.v1.currentUser', JSON.stringify(cached)],
      ['novelfever.macthu.v1.authToken', 'original-session'],
    ]);
    fetchMock
      .mockResolvedValueOnce(response(200, {...cached, isactive}))
      .mockResolvedValueOnce(response(isactive ? 200 : 403, {isactive}));
    await profile();
    expect(JSON.stringify(tree.toJSON())).toContain(
      isactive ? 'Đã kích hoạt nghe truyện' : 'Chưa kích hoạt nghe truyện',
    );
    await act(async () => {
      tree.update(
        <VoiceActivationProvider>
          <VoiceAccess setScreen={jest.fn()}>
            <Text>Player</Text>
          </VoiceAccess>
        </VoiceActivationProvider>,
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [i, path] of ['/account', '/tts/access'].entries()) {
      expect(fetchMock).toHaveBeenNthCalledWith(
        i + 1,
        expect.stringContaining(path),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer original-session',
          }),
        }),
      );
    }
    expect(tree.root.findAllByType(LoginScreen)).toHaveLength(0);
    expect(await getAuthToken()).toBe('original-session');
    if (isactive) {
      expect(JSON.stringify(tree.toJSON())).toContain('Player');
      expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    } else {
      expect(tree.root.findAllByType(Modal)).toHaveLength(1);
      expect(JSON.stringify(tree.toJSON())).toContain('8434333196');
    }
  },
);
