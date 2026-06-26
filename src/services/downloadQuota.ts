import AsyncStorage from '@react-native-async-storage/async-storage';

const DOWNLOAD_LIMIT_PER_DAY = 500;
const DOWNLOAD_QUOTA_KEY = 'novelfever.downloadQuota';

export type DownloadQuota = {
  date: string;
  used: number;
};

function todayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

async function readQuota() {
  const today = todayKey();
  const raw = await AsyncStorage.getItem(DOWNLOAD_QUOTA_KEY);
  if (!raw) {
    return {date: today, used: 0};
  }
  const quota = JSON.parse(raw) as DownloadQuota;
  return quota.date === today ? quota : {date: today, used: 0};
}

async function writeQuota(quota: DownloadQuota) {
  await AsyncStorage.setItem(DOWNLOAD_QUOTA_KEY, JSON.stringify(quota));
}

export async function getChapterDownloadQuota() {
  const quota = await readQuota();
  return {
    ...quota,
    limit: DOWNLOAD_LIMIT_PER_DAY,
    remaining: Math.max(0, DOWNLOAD_LIMIT_PER_DAY - quota.used),
  };
}

export async function reserveChapterDownloads(requested: number) {
  const quota = await readQuota();
  const remaining = Math.max(0, DOWNLOAD_LIMIT_PER_DAY - quota.used);
  const allowed = Math.max(0, Math.min(requested, remaining));
  const next = {...quota, used: quota.used + allowed};
  await writeQuota(next);
  return {
    ...next,
    allowed,
    deferred: Math.max(0, requested - allowed),
    limit: DOWNLOAD_LIMIT_PER_DAY,
    remaining: Math.max(0, DOWNLOAD_LIMIT_PER_DAY - next.used),
  };
}

export async function refundChapterDownloads(count: number) {
  if (count <= 0) {
    return getChapterDownloadQuota();
  }
  const quota = await readQuota();
  const next = {...quota, used: Math.max(0, quota.used - count)};
  await writeQuota(next);
  return {
    ...next,
    limit: DOWNLOAD_LIMIT_PER_DAY,
    remaining: Math.max(0, DOWNLOAD_LIMIT_PER_DAY - next.used),
  };
}

export const chapterDownloadLimitPerDay = DOWNLOAD_LIMIT_PER_DAY;
