export const NETWORK_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 10000] as const;
export class NetworkHttpError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'NetworkHttpError';
  }
}
export function isRetryableNetworkError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const status = Number((error as Error & {status?: number}).status);
  if (status >= 400)
    return [408, 425, 429].includes(status) || (status >= 500 && status < 600);
  return (
    error.name === 'AbortError' ||
    /network request failed|failed to fetch|fetch failed|networkerror|load failed|connection|econn|etimedout|enotfound|err_network|kết nối|mất mạng|timeout|timed out|chưa sẵn sàng|tạm thời không khả dụng/i.test(
      error.message,
    )
  );
}
export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted)
    throw Object.assign(new Error('Đã dừng tải giọng đọc.'), {
      name: 'AbortError',
    });
}
export async function retryNetwork<T>(
  operation: () => Promise<T>,
  options: {
    signal?: AbortSignal;
    wait: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
    onRetry?: (attempt: number) => void;
    onSettled?: () => void;
    keepWaiting?: boolean;
  },
) {
  let retried = false;
  try {
    for (let attempt = 0; ; attempt++) {
      throwIfAborted(options.signal);
      try {
        return await operation();
      } catch (error) {
        throwIfAborted(options.signal);
        if (!isRetryableNetworkError(error)) throw error;
        if (attempt >= NETWORK_RETRY_DELAYS_MS.length) {
          if (options.keepWaiting) {
            options.onRetry?.(6);
            await options.wait(15000, options.signal);
            continue;
          }
          throw new Error(
            'Không kết nối được sau 5 lần thử lại. Vui lòng kiểm tra mạng rồi nghe tiếp.',
          );
        }
        retried = true;
        options.onRetry?.(attempt + 1);
        await options.wait(NETWORK_RETRY_DELAYS_MS[attempt], options.signal);
      }
    }
  } finally {
    if (retried) options.onSettled?.();
  }
}
