export type SpeechSegment = {
  text: string;
  start: number;
  end: number;
};

export function clampPercent(value: number | undefined) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value || 0));
}

export function scrollOffsetToPercent({
  scrollOffset,
  contentHeight,
  viewportHeight,
}: {
  scrollOffset: number;
  contentHeight: number;
  viewportHeight: number;
}) {
  const scrollableHeight = Math.max(0, contentHeight - viewportHeight);
  if (scrollableHeight <= 0) {
    return 0;
  }
  return clampPercent(scrollOffset / scrollableHeight);
}

export function scrollPercentToOffset({
  scrollPercent,
  contentHeight,
  viewportHeight,
  fallbackOffset = 0,
}: {
  scrollPercent?: number;
  contentHeight: number;
  viewportHeight: number;
  fallbackOffset?: number;
}) {
  const scrollableHeight = Math.max(0, contentHeight - viewportHeight);
  if (scrollableHeight <= 0) {
    return 0;
  }
  if (Number.isFinite(scrollPercent)) {
    return Math.round(clampPercent(scrollPercent) * scrollableHeight);
  }
  return Math.max(0, Math.min(fallbackOffset, scrollableHeight));
}

export function percentFromTextOffset(content: string, textOffset: number) {
  if (!content.length) {
    return 0;
  }
  return clampPercent(textOffset / content.length);
}

export function textOffsetFromPercent(content: string, percent?: number) {
  if (!content.length) {
    return 0;
  }
  return nearestSpeechOffset(
    content,
    Math.floor(content.length * clampPercent(percent)),
  );
}

export function nearestSpeechOffset(content: string, targetOffset: number) {
  const max = content.length;
  const target = Math.max(0, Math.min(max, targetOffset));
  if (target <= 0 || target >= max) {
    return target;
  }

  const searchRadius = 160;
  const start = Math.max(0, target - searchRadius);
  const end = Math.min(max, target + searchRadius);
  const slice = content.slice(start, end);
  const relativeTarget = target - start;
  const boundaryPattern = /[.!?。！？]\s+|\n{2,}|\s+/g;
  let best = target;
  let bestDistance = Number.POSITIVE_INFINITY;
  let match: RegExpExecArray | null;

  while ((match = boundaryPattern.exec(slice))) {
    const boundary = start + match.index + match[0].length;
    const distance = Math.abs(boundary - target);
    if (distance < bestDistance) {
      best = boundary;
      bestDistance = distance;
    }
    if (match.index > relativeTarget && distance > bestDistance) {
      break;
    }
  }

  return best;
}

export function createSpeechSegments(content: string, maxChars = 900) {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [] as SpeechSegment[];
  }

  const segments: SpeechSegment[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    const remaining = clean.length - cursor;
    if (remaining <= maxChars) {
      segments.push({
        text: clean.slice(cursor).trim(),
        start: cursor,
        end: clean.length,
      });
      break;
    }

    const windowText = clean.slice(cursor, cursor + maxChars);
    const boundary =
      Math.max(
        windowText.lastIndexOf('. '),
        windowText.lastIndexOf('! '),
        windowText.lastIndexOf('? '),
        windowText.lastIndexOf('。'),
        windowText.lastIndexOf('！'),
        windowText.lastIndexOf('？'),
      ) + 1;
    const fallback = windowText.lastIndexOf(' ');
    const length = Math.max(
      Math.floor(maxChars * 0.65),
      boundary > 0 ? boundary : fallback > 0 ? fallback : maxChars,
    );
    const end = Math.min(clean.length, cursor + length);
    segments.push({
      text: clean.slice(cursor, end).trim(),
      start: cursor,
      end,
    });
    cursor = end;
    while (clean[cursor] === ' ') {
      cursor += 1;
    }
  }

  return segments.filter(segment => segment.text.length > 0);
}

export function speechSegmentForOffset(
  segments: SpeechSegment[],
  textOffset: number,
) {
  if (!segments.length) {
    return undefined;
  }
  const offset = Math.max(0, textOffset);
  return (
    segments.find(segment => offset >= segment.start && offset < segment.end) ||
    segments[segments.length - 1]
  );
}

export function estimateSpeechSeconds(textLength: number, rate = 0.5) {
  const speed = Math.max(0.5, rate * 2);
  return Math.max(2, Math.ceil(textLength / (12 * speed)));
}
