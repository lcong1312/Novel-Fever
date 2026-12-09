/**
 * @format
 */

import 'react-native';
import React from 'react';
import {BackHandler} from 'react-native';
import App from '../App';
import {it, jest} from '@jest/globals';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native-tts', () => ({
  addEventListener: () => ({remove: () => undefined}),
  getInitStatus: () => Promise.resolve(),
  requestInstallEngine: () => Promise.resolve(),
  setDefaultLanguage: () => Promise.resolve(),
  setDefaultRate: () => undefined,
  setDefaultPitch: () => undefined,
  speak: () => Promise.resolve(),
  stop: () => Promise.resolve(),
}));

jest.mock('../src/screen/ExploreScreen', () => ({
  ExploreScreen: () => null,
}));

// Note: test renderer must be required after react-native.
import renderer, {act} from 'react-test-renderer';

it('renders correctly', () => {
  (BackHandler as unknown as {addEventListener: jest.Mock}).addEventListener =
    jest.fn(() => ({remove: jest.fn()}));

  act(() => {
    renderer.create(<App />);
  });
});
