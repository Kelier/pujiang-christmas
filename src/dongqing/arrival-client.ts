import {backdropPalette,nightDisplay,readColors} from './backdrop-palette';
declare const ARRIVAL_WORKER_SOURCE:string;
/** 开场点云独立于主引擎。低动态、节流或设备不支持时直接保留同一批高斯的静帧。 */
function bootPreview():void{
  const overlay=document.getElementById('arrival')!,canvas=document.getElementById('arrivalCloud') as HTMLCanvasElement;
  const saved=readColors(),base=saved.background??'#000000';
  if(saved.mode==='solid'){overlay.style.backgroundColor=base;}
  else{
    const colors=backdropPalette(true,base,saved.ambient??'#c4c4c4',.08,1);
    overlay.style.background=`radial-gradient(ellipse 42% 15% at 50% 63%, ${nightDisplay(colors.street)}69, transparent),radial-gradient(ellipse 63% 68% at 50% 57%, ${nightDisplay(colors.sky)}, ${nightDisplay(colors.rim)} 85%)`;
  }
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  if(motion.matches||(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData||typeof canvas.transferControlToOffscreen!=='function'||typeof Worker==='undefined')return;
  let worker:Worker|undefined,observer:ResizeObserver|undefined,workerUrl='';
  /** 预览分辨率按显示大小设上限，手机竖屏沿用同一画幅。 */
  function size(){const width=Math.min(880,Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.5))));return {width,height:Math.max(1,Math.round(width*canvas.clientHeight/Math.max(1,canvas.clientWidth)))};}
  /** 恢复海报并及时回收独立上下文。 */
  function dispose():void{
    observer?.disconnect();delete overlay.dataset.live;
    if(worker){const closing=worker;worker=undefined;closing.postMessage('stop');setTimeout(()=>closing.terminate(),160);}
    if(workerUrl){URL.revokeObjectURL(workerUrl);workerUrl='';}
    motion.removeEventListener('change',dispose);window.removeEventListener('pagehide',dispose);
  }
  try{
    const url=new URL(overlay.dataset.cloud!,document.baseURI).href;
    const offscreen=canvas.transferControlToOffscreen();
    workerUrl=URL.createObjectURL(new Blob([ARRIVAL_WORKER_SOURCE],{type:'text/javascript'}));worker=new Worker(workerUrl);
    worker.onmessage=e=>{if(!worker)return;if(e.data==='drawing')overlay.dataset.live='true';else dispose();};
    worker.onerror=dispose;worker.postMessage({canvas:offscreen,url,...size()},[offscreen]);
    observer=new ResizeObserver(()=>worker?.postMessage(size()));observer.observe(canvas);
    window.addEventListener('arrival-finished',dispose,{once:true});window.addEventListener('pagehide',dispose,{once:true});motion.addEventListener('change',dispose);
  }catch{dispose();}
}
bootPreview();
