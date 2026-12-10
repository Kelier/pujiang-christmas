import type {LightMix} from './light-mix';
import type {PreviewMode} from './preview-modes';
import {WebGLRenderer} from 'three';
import {WebGPURenderer} from 'three/webgpu';

export type Engine = 'webgpu'|'webgl2';
export type CityRenderer = WebGPURenderer|WebGLRenderer;
interface Resume {
  style?:PreviewMode; routeSeconds?:number; routeDetached?:boolean; openingSeconds?:number|null; lightMix?:LightMix; selected:string|null; touring:boolean; playing:boolean; angle:number; time:number; showOffset:number;
  weather:'clear'|'snow'|'rain'|'mist'; night:boolean; position:number[]; target:number[]; span:number; zoom:number;
}
const ENGINE_KEY='pujiang.render-engine';
/** 读取明确选择的后端；私密模式拒绝本地存储时使用网址或默认首选项。 */
export function preferredEngine():Engine {
  const override=new URL(location.href).searchParams.get('renderer');
  if(override==='webgl2'||override==='webgpu')return override;
  try {return localStorage.getItem(ENGINE_KEY)==='webgl2'?'webgl2':'webgpu';}catch{return 'webgpu';}
}
/** 切换后端需要重新取得画布上下文，将现有镜头与城市时钟随当前历史记录保留。 */
export function changeEngine(engine:Engine,resume:Resume|null,deviceLost=false):void {
  const url=new URL(location.href);
  if(!deviceLost){
    url.searchParams.set('renderer',engine);
    try{localStorage.setItem(ENGINE_KEY,engine);}catch{/* 文件模式仍可通过网址切换。 */}
  }
  history.replaceState({...history.state,pujiangResume:resume,pujiangRecover:deviceLost},'',url);
  location.reload();
}
/** 恢复一次性的换卡机位，正常刷新仍按首页的初始导览运行。 */
export function takeResume():{resume:Resume|null;recover:boolean}{
  const state=history.state??{},resume=state.pujiangResume??null,recover=state.pujiangRecover===true;
  if(resume||recover){const clean={...state};delete clean.pujiangResume;delete clean.pujiangRecover;history.replaceState(clean,'');}
  return {resume,recover};
}
/** 验证实际后端后再显示 WebGPU；适配器或管线初始化失败时在新画布创建 WebGL2。 */
export async function openEngine(canvas:HTMLCanvasElement,wanted:Engine,recover:boolean):Promise<{renderer:CityRenderer;canvas:HTMLCanvasElement;backend:Engine}> {
  if(wanted==='webgpu'&&!recover&&navigator.gpu&&window.isSecureContext){
    let candidate:WebGPURenderer|undefined;
    try {
      candidate=new WebGPURenderer({canvas,antialias:false,alpha:true,powerPreference:'high-performance'});
      await candidate.init();
      if('isWebGPUBackend' in candidate.backend&&candidate.backend.isWebGPUBackend===true){
        return {renderer:candidate,canvas,backend:'webgpu'};
      }
    }catch{/* 原生适配器不可用或初始化失败时继续使用兼容渲染。 */}
    try{candidate?.dispose();}catch{/* 尚未初始化的上下文可能没有分配完整资源。 */}
    const replacement=canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(replacement);canvas=replacement;
  }
  return {renderer:new WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'high-performance'}),canvas,backend:'webgl2'};
}
/** 状态文字反映实际后端，选项反映用户希望使用的后端。 */
export function engineControl(wanted:Engine,actual:Engine,onChange:(engine:Engine)=>void):void{
  const select=document.getElementById('engine') as HTMLSelectElement,status=document.getElementById('engineStatus')!;
  select.value=wanted;select.disabled=false;
  status.textContent=actual==='webgpu'?'WebGPU 已启用':wanted==='webgpu'?'WebGPU 暂不可用，当前使用 WebGL 2':'WebGL 2 已启用';
  select.onchange=()=>onChange(select.value==='webgl2'?'webgl2':'webgpu');
}
