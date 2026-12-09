const MUSIC_PREF='pujiang.christmas-music';
const MUSIC_VOLUME=.39;

/** 首次与场景交互时启动本地配乐，保留静音偏好，离开页面时让音乐休息。 */
export function winterMusic():void {
  const audio=document.getElementById('score') as HTMLAudioElement;
  const toggle=document.getElementById('music') as HTMLButtonElement;
  const label=document.getElementById('musicLabel')!;
  let enabled=true,activated=false,starting=false,failed=false;
  try{enabled=localStorage.getItem(MUSIC_PREF)!=='off';}catch{/* 私密窗口也可以在当前会话内开关音乐。 */}
  audio.volume=MUSIC_VOLUME;
  /** 按真实播放状态更新读屏提示，播放失败时仍能点按重试。 */
  function sync():void{
    const playing=!audio.paused&&!failed;
    const action=playing?'静音圣诞配乐':failed?'重试圣诞配乐':'播放圣诞配乐';
    toggle.setAttribute('aria-pressed',String(playing));toggle.setAttribute('aria-label',action);
    toggle.title=action+' · 江畔的圣诞窗';label.textContent=playing?'配乐开':'配乐关';
  }
  /** 浏览器允许有声播放后再加载录音；绕行、切机位和暂停巡游均不改动播放进度。 */
  async function play():Promise<void>{
    if(!enabled||!activated||document.hidden||starting||!audio.paused)return;
    starting=true;failed=false;
    try{await audio.play();if(!enabled||document.hidden)audio.pause();}
    catch{failed=enabled&&!document.hidden;}
    finally{starting=false;sync();}
  }
  /** 保存明确开关，新的页面和重新选择渲染器时沿用。 */
  function preference(value:boolean):void{
    enabled=value;
    try{localStorage.setItem(MUSIC_PREF,value?'on':'off');}catch{/* 页面内偏好仍生效。 */}
  }
  toggle.onclick=()=>{
    activated=true;
    if(!audio.paused||starting){preference(false);audio.pause();failed=false;sync();}
    else{preference(true);void play();}
  };
  /** 触摸抬起和键盘激活均能解锁声音，唤出面板时的鼠标移动不会自行发声。 */
  function gesture(event:Event):void{
    if(activated&&!failed||toggle.contains(event.target as Node))return;
    if(event instanceof KeyboardEvent&&(event.repeat||!['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)))return;
    activated=true;void play();
  }
  document.addEventListener('pointerup',gesture);
  document.addEventListener('keydown',gesture);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();else void play();});
  window.addEventListener('pagehide',()=>audio.pause());
  window.addEventListener('pageshow',()=>{void play();});
  audio.addEventListener('playing',sync);audio.addEventListener('pause',sync);
  audio.addEventListener('error',()=>{failed=true;sync();});
  sync();
}
