// Match Android's ttsRate * 2 and CitVoiceModule's 0.5–3.0 clamp.
export const speeds = Array.from({length: 29}, (_, i) => (i + 2) / 10);
export const playbackSpeed = value => Math.max(0.5, Number(value));

// Match createSpeechSegments(content, 300) so the API uses the same clips
// across Android and the browser, including pauses at sentence boundaries.
export function speechSegments(content) {
  const clean = content.replace(/\s+/g, ' ').trim();
  const result = [];
  let start = 0;
  while (start < clean.length) {
    const chunk = clean.slice(start, start + 300);
    let length = chunk.length;
    if (start + length < clean.length) {
      const boundary =
        Math.max(
          ...['. ', '! ', '? ', '。', '！', '？'].map(mark =>
            chunk.lastIndexOf(mark),
          ),
        ) + 1;
      const space = chunk.lastIndexOf(' ');
      length = Math.max(195, boundary || (space > 0 ? space : 300));
    }
    result.push({start, text: chunk.slice(0, length).trim()});
    start += length;
    if (clean[start] === ' ') start++;
  }
  return result;
}

// WSOLA for mono narration. Align overlapping windows of the original
// waveform before crossfading them. The sample rate and voice pitch stay fixed.
export function stretch(buffer, rate) {
  if (rate === 1) return buffer;
  const sampleRate = buffer.sampleRate;
  const input = buffer.getChannelData(0);
  const length = Math.max(1, Math.round(input.length / rate));
  const result = new AudioBuffer({sampleRate, length, numberOfChannels: 1});
  const output = result.getChannelData(0);
  const hop = Math.max(1, Math.round(sampleRate * 0.016));
  const radius = Math.round(sampleRate * 0.012);
  const stride = Math.max(1, Math.round(sampleRate / 6000));
  const frame = 2 * hop;
  output.set(input.subarray(0, Math.min(frame, length)));
  for (let dest = hop; dest < length; dest += hop) {
    const count = Math.min(frame, length - dest, input.length);
    const overlap = Math.min(hop, count);
    const center = Math.min(input.length - count, Math.round(dest * rate));
    let best = center;
    let score = -Infinity;
    // Coarse search at 6 kHz, then refine the alignment to a single sample.
    function search(from, to, step) {
      const limit = Math.min(input.length - count, to);
      for (let pos = Math.max(0, from); pos <= limit; pos += step) {
        let dot = 0,
          energy = 1e-9;
        for (let j = 0; j < overlap; j += stride) {
          const value = input[pos + j];
          dot += output[dest + j] * value;
          energy += value * value;
        }
        const correlation = dot / Math.sqrt(energy);
        if (
          correlation > score ||
          (correlation === score &&
            Math.abs(pos - center) < Math.abs(best - center))
        ) {
          score = correlation;
          best = pos;
        }
      }
    }
    search(center - radius, center + radius, stride);
    search(best - stride, best + stride, 1);
    for (let j = 0; j < overlap; j++) {
      const weight = j / overlap;
      output[dest + j] += weight * (input[best + j] - output[dest + j]);
    }
    output.set(input.subarray(best + overlap, best + count), dest + overlap);
  }
  return result;
}
