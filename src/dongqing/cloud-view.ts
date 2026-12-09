import type {Group,Object3D,Scene} from 'three';
import {makeGaussianCloud} from './gaussian-cloud';
import {downloadGaussians,loadGaussianAsset} from './cloud-asset';

const MINIMUM_CITY_POINTS=1_280_000;

/** 保存一份点集，在泼溅模式中用它替换静态城市，通过同一深度缓冲与动态演员合成。 */
export function gaussianView(scene:Scene,gpu:boolean,staticRoots:Object3D[],redraw:()=>void,onFail:()=>void) {
  const museum=document.getElementById('museum')!,info=document.getElementById('cloudInfo')!;
  const status=document.getElementById('cloudStatus')!,save=document.getElementById('saveCloud') as HTMLButtonElement;
  const loading=document.getElementById('cloudLoading')!;
  let cloud:Group|undefined,source:ArrayBuffer|undefined,pending=false,active=false;
  let countText='';
  museum.dataset.splatState='idle';
  /** 同时请求同一资源时共用正在进行的加载，读取失败后允许再次选择。 */
  async function load():Promise<void> {
    if(cloud||pending)return;
    pending=true;museum.dataset.splatState='loading';status.textContent='正在读取三维点云…';
    try{
      const bytes=await loadGaussianAsset();
      if(bytes.byteLength<24||new DataView(bytes).getUint32(8,true)<MINIMUM_CITY_POINTS)throw new Error('城市点云记录不足');
      cloud=makeGaussianCloud(bytes,gpu,redraw);cloud.visible=false;scene.add(cloud);source=bytes;
      const count=Number(cloud.userData.splatCount);
      countText=count.toLocaleString('en-US')+' 个高斯点';
      status.textContent=countText;museum.dataset.splatCount=String(count);save.hidden=false;
      redraw();
    }catch{
      museum.dataset.splatState='error';status.textContent='点云读取失败';
      if(active)onFail();
    }finally{pending=false;loading.hidden=true;}
  }
  /** 普通街景和其他风格均不传输点集，用户切回时复用已上传的实例数据。 */
  function select(enabled:boolean):void {
    active=enabled;info.hidden=!enabled;loading.hidden=!enabled||Boolean(cloud);
    if(enabled)void load();
  }
  /** 暂时切换静态几何。绘制完成就恢复，GLB 导出和其他机位共享原本的场景层级。 */
  function draw(render:()=>void):boolean {
    if(!cloud||!active)return false;
    const previous=staticRoots.map(root=>root.visible);
    for(const root of staticRoots)root.visible=false;
    cloud.visible=true;
    try{render();if(museum.dataset.splatState!=='ready')museum.dataset.splatState='ready';}
    finally{
      cloud.visible=false;
      for(let i=0;i<staticRoots.length;i++)staticRoots[i].visible=previous[i];
    }
    return true;
  }
  save.onclick=async()=>{
    if(!source||save.disabled)return;
    save.disabled=true;status.textContent='正在导出 .splat…';
    try{await downloadGaussians(source);status.textContent=countText;}
    catch{status.textContent='导出失败，可点按重试';}
    finally{save.disabled=false;}
  };
  return {select,draw};
}
