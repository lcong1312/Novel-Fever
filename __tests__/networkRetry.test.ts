import {expect, it, jest} from '@jest/globals';
import {
  NetworkHttpError,
  retryNetwork,
  NETWORK_RETRY_DELAYS_MS,
} from '../src/services/networkRetry';

it('retries five times with backoff and recovers on the final attempt', async () => {
  let calls = 0;
  const operation = jest.fn(async () => {
    if (++calls <= 5) throw new TypeError('Network request failed');
    return 'audio';
  });
  const wait = jest.fn(async (_ms: number) => {});
  const onRetry = jest.fn();
  const onSettled = jest.fn();
  expect(await retryNetwork(operation, {wait, onRetry, onSettled})).toBe(
    'audio',
  );
  expect(operation).toHaveBeenCalledTimes(6);
  expect(wait.mock.calls.map(call => call[0])).toEqual([
    ...NETWORK_RETRY_DELAYS_MS,
  ]);
  expect(onRetry.mock.calls.map(call => call[0])).toEqual([1, 2, 3, 4, 5]);
  expect(onSettled).toHaveBeenCalledTimes(1);
});

it('stops after five unsuccessful retries', async () => {
  const operation = jest.fn(async () => {
    throw new NetworkHttpError('Unavailable', 503);
  });
  await expect(retryNetwork(operation, {wait: async () => {}})).rejects.toThrow(
    '5 lần',
  );
  expect(operation).toHaveBeenCalledTimes(6);
});

it.each([400, 401, 403, 404, 422])(
  'does not retry permanent HTTP %i errors',
  async status => {
    const operation = jest.fn(async () => {
      throw new NetworkHttpError('Invalid', status);
    });
    await expect(
      retryNetwork(operation, {wait: async () => {}}),
    ).rejects.toThrow('Invalid');
    expect(operation).toHaveBeenCalledTimes(1);
  },
);

it.each([408, 429, 500, 502, 503, 504])(
  'recovers from HTTP %i',
  async status => {
    const operation = jest
      .fn(async () => 'ready')
      .mockRejectedValueOnce(new NetworkHttpError('Unavailable', status));
    expect(await retryNetwork(operation, {wait: async () => {}})).toBe('ready');
    expect(operation).toHaveBeenCalledTimes(2);
  },
);

it('does not issue another request after cancellation during backoff', async () => {
  const controller = new AbortController();
  const operation = jest.fn(async () => {
    throw new TypeError('Network request failed');
  });
  await expect(
    retryNetwork(operation, {
      signal: controller.signal,
      wait: async () => {
        controller.abort();
      },
    }),
  ).rejects.toMatchObject({name: 'AbortError'});
  expect(operation).toHaveBeenCalledTimes(1);
});
