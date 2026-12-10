type LightCue = readonly [number, number, number, number, number, number, number, number, number, number];
declare const ARRIVAL_LIGHTS: Readonly<Record<'wide' | 'portrait', readonly LightCue[]>>;

/** 将已按当前镜头投影的高斯分层交给浏览器合成。主线程建城时无需另开 GPU 设备。 */
function bootPreview(): void {
  const overlay = document.getElementById('arrival')!;
  const points = document.getElementById('arrivalLights') as HTMLImageElement;
  const lamps = document.getElementById('arrivalLamps')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-aspect-ratio: 3/4)');
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;

  /** 按画幅选择同一镜头的前景和光点；节流和低动态模式只需第一张图。 */
  function compose(): void {
    lamps.replaceChildren();
    if (motion.matches || connection?.saveData) {
      points.removeAttribute('src');
      overlay.removeAttribute('data-motion');
      return;
    }
    const format = narrow.matches ? 'portrait' : 'wide';
    const referenceWidth = narrow.matches ? 432 : 1120;
    points.src = points.dataset[format]!;
    const fragment = document.createDocumentFragment();
    for (const [x,y,r,g,b,sx,sy,angle,phase,lifetime] of ARRIVAL_LIGHTS[format]) {
      const light = document.createElement('i');
      light.style.left = 100*x+'%';
      light.style.top = 100*y+'%';
      light.style.width = 600*sx/referenceWidth+'%';
      light.style.aspectRatio = String(sx/sy);
      light.style.color = 'rgb('+r+' '+g+' '+b+')';
      light.style.rotate = angle+'rad';
      light.style.animationDuration = 4.6*lifetime+'s';
      light.style.animationDelay = -phase+'s';
      fragment.append(light);
    }
    lamps.append(fragment);
    overlay.dataset.motion = 'true';
  }
  /** 进入实景后交还合成层，切换横竖屏也不再请求开场图片。 */
  function dispose(): void {
    narrow.removeEventListener('change',compose);
    motion.removeEventListener('change',compose);
    window.removeEventListener('arrival-finished',dispose);
    window.removeEventListener('pagehide',dispose);
    lamps.replaceChildren();
    overlay.removeAttribute('data-motion');
  }
  compose();
  narrow.addEventListener('change',compose);
  motion.addEventListener('change',compose);
  window.addEventListener('arrival-finished',dispose,{once:true});
  window.addEventListener('pagehide',dispose,{once:true});
}
bootPreview();
export {};
