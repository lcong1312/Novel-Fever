import React from 'react';
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals';
import Clipboard from '@react-native-clipboard/clipboard';
import {Alert, DeviceEventEmitter, Modal, Pressable, Text} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {VoiceAccess} from '../src/screen/VoiceAccess';
import {VoiceActivationProvider} from '../src/screen/VoiceActivation';
import {LoginScreen} from '../src/screen/LoginScreen';
import {getAuthToken, clearSession, saveSession} from '../src/services/storage';
import {login} from '../src/services/api';

const mockBack = jest.fn();
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({goBack: mockBack}),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/storage', () => ({
  getAuthToken: jest.fn(),
  clearSession: jest.fn(async () => undefined),
  saveSession: jest.fn(async () => undefined),
}));
jest.mock('../src/services/api', () => ({login: jest.fn()}));

let tree: ReturnType<typeof renderer.create>;
const originalFetch = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(getAuthToken).mockResolvedValue(null);
  global.fetch = jest.fn() as unknown as typeof fetch;
});
afterEach(() => {
  act(() => tree.unmount());
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

async function open() {
  await act(async () => {
    tree = renderer.create(
      <VoiceActivationProvider>
        <VoiceAccess setScreen={jest.fn()}>
          <Text testID="authorized-player">Nghe truyện</Text>
        </VoiceAccess>
      </VoiceActivationProvider>,
    );
  });
}
const players = () => tree.root.findAllByProps({testID: 'authorized-player'});
const prompts = () => tree.root.findAllByType(Modal);
function button(label: string) {
  return tree.root
    .findAllByType(Pressable)
    .find(item => item.props.accessibilityLabel === label)!;
}

it.each([false, true])(
  'returns from login to the requested player only when active (%s)',
  async isactive => {
    await open();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(prompts()).toHaveLength(0);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(players()).toHaveLength(0);
    const form = tree.root.findByType(LoginScreen);
    jest.mocked(login).mockResolvedValueOnce({
      token: 'session',
      user: {id: '1', name: 'Reader', isactive},
    });
    const submit = form
      .findAllByType(Pressable)
      .find(button =>
        button
          .findAllByType(Text)
          .some(label => label.props.children === 'Đăng nhập'),
      )!;
    await act(async () => {
      await submit.props.onPress();
    });
    expect(saveSession).toHaveBeenCalled();
    if (isactive) {
      expect(players().length).toBeGreaterThan(0);
      expect(prompts()).toHaveLength(0);
      expect(Alert.alert).not.toHaveBeenCalled();
    } else {
      expect(players()).toHaveLength(0);
      expect(prompts()).toHaveLength(1);
      expect(JSON.stringify(tree.toJSON())).toContain('8434333196');
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(mockBack).toHaveBeenCalled();
    }
  },
);

it('checks the current account, removes the player and alerts only once on revocation', async () => {
  jest.mocked(getAuthToken).mockResolvedValue('saved-token');
  jest.mocked(global.fetch).mockResolvedValue({
    ok: true,
    json: async () => ({success: true, data: {isactive: true}}),
  } as Response);
  await open();
  expect(global.fetch).toHaveBeenCalledWith(
    expect.stringContaining('/tts/access'),
    expect.objectContaining({
      headers: expect.objectContaining({Authorization: 'Bearer saved-token'}),
    }),
  );
  expect(players().length).toBeGreaterThan(0);
  act(() => {
    DeviceEventEmitter.emit('cit-voice-access-denied', 403);
    DeviceEventEmitter.emit('cit-voice-access-denied', 403);
  });
  expect(players()).toHaveLength(0);
  expect(prompts()).toHaveLength(1);
  expect(mockBack).toHaveBeenCalledTimes(1);
  act(() => prompts()[0].props.onRequestClose());
  expect(prompts()).toHaveLength(0);
  expect(clearSession).not.toHaveBeenCalled();
});

it('shows login without any alert for expired sessions', async () => {
  jest.mocked(getAuthToken).mockResolvedValue('old-session');
  jest.mocked(global.fetch).mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({success: false, message: 'Đăng nhập. Liên hệ Zalo.'}),
  } as Response);
  await open();
  expect(clearSession).toHaveBeenCalled();
  expect(prompts()).toHaveLength(0);
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(tree.root.findByType(LoginScreen)).toBeDefined();
  expect(players()).toHaveLength(0);
});

it('shows only the activation prompt when an existing login is inactive', async () => {
  jest.mocked(getAuthToken).mockResolvedValue('saved-token');
  jest.mocked(global.fetch).mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({success: false}),
  } as Response);
  await open();
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(0);
  expect(players()).toHaveLength(0);
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(prompts()).toHaveLength(1);
  expect(Clipboard.setString).not.toHaveBeenCalled();
  act(() => button('Sao chép số Zalo').props.onPress());
  expect(Clipboard.setString).toHaveBeenCalledWith('8434333196');
  expect(JSON.stringify(tree.toJSON())).toContain('Đã sao chép');
  act(() => button('Đóng').props.onPress());
  expect(prompts()).toHaveLength(0);
  expect(clearSession).not.toHaveBeenCalled();
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it('keeps the dialog over the returning reader until the backdrop is tapped', async () => {
  jest.mocked(getAuthToken).mockResolvedValue('inactive-session');
  jest.mocked(global.fetch).mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({success: false}),
  } as Response);
  await open();
  act(() => {
    tree.update(
      <VoiceActivationProvider>
        <Text>Chương đang đọc</Text>
      </VoiceActivationProvider>,
    );
  });
  expect(prompts()).toHaveLength(1);
  act(() =>
    tree.root.findByProps({testID: 'activation-backdrop'}).props.onPress(),
  );
  expect(prompts()).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).toContain('Chương đang đọc');
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(clearSession).not.toHaveBeenCalled();
});
