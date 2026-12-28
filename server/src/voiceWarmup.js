// VieNeu keeps captured CUDA graphs in the Python process. Use its normal
// synthesis path so the tokenizer and audio decoder are initialized too.
const short = 'Hôm nay trời đẹp.';
const passage = 'Buổi sớm, mặt trời vừa lên sau rặng núi. Trên con đường nhỏ, tiếng chim hót vang trong những tán cây xanh. Cả làng dần thức giấc trong tiếng gà gáy bên bờ sông. Ông lão cầm chiếc giỏ tre, bước qua cánh cổng nhỏ.';
const paragraph = passage + ' Ông dừng lại bên hàng rào để ngắm nhìn những bông hoa vừa nở trong vườn.';

export function warmupBatches(memory) {
  if (!memory.available || memory.graphs !== 0 || !(memory.max_graphs > 0)) return [];
  // Leave headroom for real requests. Never raise CIT's configured VRAM limit.
  const spare = memory.effective_limit_gb - memory.used_gb;
  if (!(spare >= 0.75)) return [];
  const batches = [[short]];
  if (memory.max_graphs >= 2 && spare >= 1.5) batches.push(Array(4).fill(passage));
  if (memory.max_graphs >= 3 && spare >= 2.5) {
    // Like the reader's 300-character clips, each paragraph splits into two
    // chunks at VieNeu's 256-character limit, filling its eight-row batch.
    batches.push(Array(4).fill(paragraph));
  }
  return batches;
}

export function startVoiceWarmup({upstream, getVoice, synthesize, isBusy}) {
  let stopped = false, timer;
  let lastError, failures = 0, noGraphs = false;
  const readMemory = async () => (await upstream('/api/gpu/memory')).json();
  async function check() {
    let delay = 30000;
    try {
      if (isBusy()) return;
      const health = await (await upstream('/health')).json();
      if (health.status !== 'ok' || health.device !== 'cuda' || health.backend !== 'pytorch') {
        noGraphs = false;
        if (health.status === 'loading') delay = 5000;
        return;
      }
      const memory = await readMemory();
      if (memory.graphs > 0) noGraphs = false;
      // Some installations disable CUDA graphs. Do not synthesize on a loop.
      if (noGraphs) return;
      const batches = warmupBatches(memory);
      if (!batches.length || stopped || isBusy()) return;
      const voice = await getVoice(health);
      if (!voice) throw new Error('CIT chưa có giọng đọc cài sẵn.');
      for (const texts of batches) {
        if (stopped || isBusy()) return;
        await synthesize(voice, texts);
      }
      if (stopped) return;
      const warmed = await readMemory();
      noGraphs = warmed.graphs === 0;
      lastError = undefined;
      failures = 0;
      console.log(`CIT đã đọc thử xong (${warmed.graphs} CUDA graph, ${warmed.used_gb} GiB VRAM).`);
    } catch (error) {
      // A missing or restarting CIT must never take the book API down.
      if (!stopped && lastError !== error.message) console.warn('CIT chưa đọc thử được', error.message);
      lastError = error.message;
      delay = Math.min(300000, 5000 * 2 ** failures++);
    } finally {
      // Only poll readiness after warm-up. A restarted CIT has zero graphs.
      if (!stopped) timer = setTimeout(check, delay).unref();
    }
  }
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
