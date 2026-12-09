import {describe, expect, it} from '@jest/globals';
import {
  createSpeechSegments,
  percentFromTextOffset,
  scrollOffsetToPercent,
  scrollPercentToOffset,
  speechSegmentForOffset,
  textOffsetFromPercent,
} from '../src/services/progress';

describe('progress helpers', () => {
  it('converts scroll offset and percent with fallback support', () => {
    const percent = scrollOffsetToPercent({
      scrollOffset: 300,
      contentHeight: 1200,
      viewportHeight: 600,
    });

    expect(percent).toBe(0.5);
    expect(
      scrollPercentToOffset({
        scrollPercent: percent,
        contentHeight: 1600,
        viewportHeight: 600,
        fallbackOffset: 120,
      }),
    ).toBe(500);
    expect(
      scrollPercentToOffset({
        contentHeight: 1600,
        viewportHeight: 600,
        fallbackOffset: 120,
      }),
    ).toBe(120);
  });

  it('converts text offset and percent near readable boundaries', () => {
    const content = 'Một câu mở đầu. Một câu thứ hai dài hơn.';
    const percent = percentFromTextOffset(content, content.length / 2);
    const offset = textOffsetFromPercent(content, percent);

    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThanOrEqual(content.length);
  });

  it('splits speech into ordered readable segments', () => {
    const content =
      'Câu thứ nhất rất ngắn. Câu thứ hai dài hơn một chút để kiểm tra. Câu thứ ba kết thúc.';
    const segments = createSpeechSegments(content, 36);

    expect(segments.length).toBeGreaterThan(1);
    expect(segments[0].start).toBe(0);
    expect(segments[segments.length - 1].end).toBe(content.length);
    expect(speechSegmentForOffset(segments, segments[1].start)?.start).toBe(
      segments[1].start,
    );
  });
});
