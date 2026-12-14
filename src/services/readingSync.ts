import {syncReading} from './api';
import {getAuthToken, markLibrarySyncPending, saveProgress} from './storage';
import type {ReadingProgress} from '../types';
import {clearScreenCache} from './screenCache';

const pending = new Map<
  string,
  {progress: ReadingProgress; token: string | null}
>();
let uploading = false;

// Serialize uploads so a slower request cannot replace a later scroll position.
async function uploadPending() {
  if (uploading) {
    return;
  }
  uploading = true;
  try {
    while (pending.size) {
      const [key, entry] = pending.entries().next().value as [
        string,
        {progress: ReadingProgress; token: string | null},
      ];
      pending.delete(key);
      const {progress, token} = entry;
      if (!token) {
        await markLibrarySyncPending();
        continue;
      }
      try {
        await syncReading({...progress, token});
      } catch (error) {
        await markLibrarySyncPending();
        console.error('Error syncing reading progress:', error);
      }
    }
  } finally {
    uploading = false;
  }
}

export async function saveReadingProgress(progress: ReadingProgress) {
  const [, token] = await Promise.all([saveProgress(progress), getAuthToken()]);
  clearScreenCache('screen:library:history');
  clearScreenCache('screen:library:bookmark');
  pending.set(`${token || 'guest'}:${progress.bookId}`, {progress, token});
  void uploadPending().catch(error =>
    console.error('Error uploading reading progress:', error),
  );
}
