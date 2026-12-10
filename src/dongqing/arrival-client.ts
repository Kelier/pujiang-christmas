import {backdropPalette, nightDisplay, readColors} from './backdrop-palette';

/** 原点云首帧立即显示，窄屏先播小尺寸片源，实时街景随时可以接管。 */
function bootPreview(): void {
  const overlay = document.getElementById('arrival')!;
  const video = document.getElementById('arrivalFilm') as HTMLVideoElement;
  const poster = overlay.querySelector('img')!;
  const compact = matchMedia('(max-width: 520px)').matches;
  const saved = readColors(), base = saved.background ?? '#000000';
  if (saved.mode === 'solid') overlay.style.backgroundColor = base;
  else {
    const colors = backdropPalette(true, base, saved.ambient ?? '#c4c4c4', .08, 1);
    overlay.style.background = `radial-gradient(ellipse 42% 15% at 50% 63%, ${nightDisplay(colors.street)}69, transparent), radial-gradient(ellipse 63% 68% at 50% 57%, ${nightDisplay(colors.sky)}, ${nightDisplay(colors.rim)} 85%)`;
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
  if (connection?.saveData) overlay.dataset.still = 'true';
  let armed = false, finished = false;

  /** 静帧在磁盘或慢网络上也可独立显示；进入街景后释放解码器。 */
  function stopFilm(): void {
    delete overlay.dataset.live;
    if (!video.hasAttribute('src')) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  /** 播放失败或用户要求低动态时，继续使用同一机位的原始海报。 */
  async function playFilm(): Promise<void> {
    if (!armed || finished || motion.matches || connection?.saveData || !video.canPlayType('video/mp4')) {
      stopFilm();
      return;
    }
    if (document.hidden) { video.pause(); return; }
    if (!video.hasAttribute('src')) video.src = compact ? video.dataset.compactSrc! : video.dataset.src!;
    try { await video.play(); } catch { delete overlay.dataset.live; }
  }

  video.addEventListener('playing', () => { if (!finished && !motion.matches) overlay.dataset.live = 'true'; });
  video.addEventListener('error', () => { delete overlay.dataset.live; });
  /** 小屏在海报送达后就解码，避开建城和着色器编译同时占用主线程的时段。 */
  function armFilm(): void {
    if (armed || finished) return;
    armed = true;
    void playFilm();
  }
  window.addEventListener('arrival-play', armFilm, {once: true});
  if (compact) {
    if (poster.complete) armFilm();
    else poster.addEventListener('load', armFilm, {once: true});
  }
  motion.addEventListener('change', playFilm);
  document.addEventListener('visibilitychange', playFilm);
  window.addEventListener('arrival-finished', () => {
    finished = true;
    stopFilm();
    poster.removeEventListener('load', armFilm);
    motion.removeEventListener('change', playFilm);
    document.removeEventListener('visibilitychange', playFilm);
  }, {once: true});
}
bootPreview();
