import {useEffect, useState} from 'react';

// Give the native shell and loading indicator two frames before mounting content.
export function useScreenReady(key: string) {
  const [readyKey, setReadyKey] = useState<string>();
  useEffect(() => {
    let secondFrame: number | undefined;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setReadyKey(key));
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== undefined) {
        cancelAnimationFrame(secondFrame);
      }
    };
  }, [key]);
  return readyKey === key;
}
