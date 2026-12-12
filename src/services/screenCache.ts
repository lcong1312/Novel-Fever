const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

type CacheEntry<T> = {
  value: T;
  updatedAt: number;
};

const memoryCache = new Map<string, CacheEntry<unknown>>();

export function clearAllScreenCaches() {
  memoryCache.clear();
}

export function getScreenCache<T>(
  key: string,
  ttlMs = DEFAULT_CACHE_TTL_MS,
): T | undefined {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    return undefined;
  }
  if (Date.now() - entry.updatedAt > ttlMs) {
    return undefined;
  }
  return entry.value;
}

export function getAnyScreenCache<T>(key: string): T | undefined {
  return (memoryCache.get(key) as CacheEntry<T> | undefined)?.value;
}

export function setScreenCache<T>(key: string, value: T) {
  memoryCache.delete(key);
  memoryCache.set(key, {value, updatedAt: Date.now()});
  while (memoryCache.size > 48) {
    memoryCache.delete(memoryCache.keys().next().value as string);
  }
}

export function patchScreenCache<T extends object>(
  key: string,
  value: Partial<T>,
) {
  const current = getAnyScreenCache<T>(key);
  setScreenCache(key, {...(current || ({} as T)), ...value} as T);
}

export function isScreenCacheFresh(key: string, ttlMs = DEFAULT_CACHE_TTL_MS) {
  const entry = memoryCache.get(key);
  return Boolean(entry && Date.now() - entry.updatedAt <= ttlMs);
}

export function clearScreenCache(key: string) {
  memoryCache.delete(key);
}
