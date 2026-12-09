/** 分段估计可见帧的负担，持续变慢才降低分辨率，恢复必须经过更长观察期。 */
export function frameBudget() {
  let scale = 1,
    elapsed = 0,
    frames = 0,
    fastWindows = 0,
    settle = 1.35;
  let nextSample = 0,
    pending = false;
  const samples: number[] = [];
  let effects=1;
  /** 窗口变化时保留设备的画质等级，丢弃过渡期的帧样本。 */
  function reset(): void {
    elapsed = 0;
    frames = 0;
    fastWindows = 0;
    settle = 1.35;
    samples.length = 0;
  }
  /** 异步计时偶发的真实帧。完成通知包含排队、CPU 提交和 GPU 执行，渲染线程无需等待。 */
  function measure(queue: GPUQueue | undefined, start: number): void {
    if (!queue || pending || start < nextSample || settle > 0) return;
    nextSample = start + 270;
    pending = true;
    const submitted=performance.now();
    void (async () => {
      try {
        await queue.onSubmittedWorkDone();
        const done=performance.now();
        const cpu=submitted-start,gpuTail=done-submitted;
        // CPU 准备或首次编译独自超预算时，降低图像分辨率无法缩短该段等待。
        const cost=(cpu>17&&gpuTail<7?gpuTail+3:done-start)/1000;
        if (cost > 0 && cost < 0.35 && !document.hidden) samples.push(cost);
      } catch {
        /* 设备丢失时由渲染器执行恢复。 */
      } finally {
        pending = false;
      }
    })();
  }
  /** 有队列反馈时，以提交帧的中位耗时控制清晰度，避免低刷新率显示器触发连续降档。 */
  function observe(delta: number, hasQueue: boolean): boolean {
    if (delta <= 0 || delta > 0.35) {
      elapsed = 0;
      frames = 0;
      samples.length = 0;
      return false;
    }
    if (settle > 0) {
      settle -= delta;
      return false;
    }
    elapsed += delta;
    frames++;
    if (elapsed < 1.35 || (hasQueue && samples.length < 4)) return false;
    const cost = hasQueue ? samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)] : elapsed / frames;
    elapsed = 0;
    frames = 0;
    samples.length = 0;
    if(hasQueue&&cost>.021&&effects===1){
      effects=.66;fastWindows=0;settle=.8;return true;
    }
    // 先缩小反射与散射附件，再按持续的真实负载调整主画面的像素数。
    const minimum = hasQueue && cost > 0.045 ? 0.60 : hasQueue ? 0.77 : 0.65;
    if (cost > (hasQueue ? 0.023 : 0.025) && scale > minimum) {
      scale = Math.max(minimum, scale - 0.1);
      fastWindows = 0;
      settle = 0.6;
      return true;
    }
    fastWindows = cost < (hasQueue ? 0.014 : 0.018) ? fastWindows + 1 : 0;
    if (fastWindows >= 4 && (scale < 1||effects<1)) {
      if(scale>=1)effects=1;
      scale = Math.min(1, scale + 0.05);
      fastWindows = 0;
      settle = 0.75;
      return true;
    }
    return false;
  }
  /** 以实际像素数设上限；浏览器界面的文字始终以屏幕分辨率显示。 */
  function ratio(width: number, height: number, gpu: boolean): number {
    return Math.min(devicePixelRatio, 1.5, Math.sqrt((gpu ? 1_850_000 : 1_350_000) / (width * height))) * scale;
  }
  return { ratio, observe, reset, measure, get effects(){return effects;} };
}
