import * as THREE from 'three';
import {SHANGHAI_PROBES} from './reflection-probe-data';

export type ProbeLocation=keyof typeof SHANGHAI_PROBES;
export type SurfaceFinish='stone'|'glass'|'metal'|'timber'|'fabric'|'ceramic'|'wetStone';
const PROBES=new Map<ProbeLocation,THREE.DataTexture>();
const FIELDS=new Map<SurfaceFinish,{roughnessMap:THREE.CanvasTexture;normalMap:THREE.CanvasTexture}>();
const SURFACES=new Map<string,THREE.MeshStandardMaterial>();

/** 将实景采样的对数色表和游程索引解码成线性半浮点环境；预过滤由当前渲染后端完成。 */
export function architecturalProbe(location:ProbeLocation):THREE.DataTexture {
  const cached=PROBES.get(location);if(cached)return cached;
  const [paletteCode,indicesCode]=SHANGHAI_PROBES[location];
  const palette=Float32Array.from(atob(paletteCode),c=>(Math.pow(97,c.charCodeAt(0)/255)-1)*.25);
  const packed=atob(indicesCode),indices=new Uint8Array(192*96);let write=0;
  for(let i=0;i<packed.length;){const tag=packed.charCodeAt(i++),size=tag&127;
    if(tag>=128){indices.fill(packed.charCodeAt(i++),write,write+size);write+=size;}
    else for(let j=0;j<size;j++)indices[write++]=packed.charCodeAt(i++);
  }
  const width=512,height=256,data=new Uint16Array(width*height*4),alpha=THREE.DataUtils.toHalfFloat(1);
  for(let y=0;y<height;y++){
    const v=THREE.MathUtils.clamp((y+.5)*96/height-.5,0,95),y0=Math.floor(v),y1=Math.min(95,y0+1),fy=v-y0;
    for(let x=0;x<width;x++){
      const u=(x+.5)*192/width-.5,x0=Math.floor(u),fx=u-x0;
      const lo=(x0+192)%192,hi=(lo+1)%192,offset=4*(y*width+x);
      const a=3*indices[y0*192+lo],b=3*indices[y0*192+hi],c=3*indices[y1*192+lo],d=3*indices[y1*192+hi];
      for(let j=0;j<3;j++)data[offset+j]=THREE.DataUtils.toHalfFloat((1-fy)*(palette[a+j]+fx*(palette[b+j]-palette[a+j]))+fy*(palette[c+j]+fx*(palette[d+j]-palette[c+j])));
      data[offset+3]=alpha;
    }
  }
  const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.name='浦江反射环境 · '+location;texture.mapping=THREE.EquirectangularReflectionMapping;texture.needsUpdate=true;
  PROBES.set(location,texture);return texture;
}

/** 同一区域的重复饰面共用一对无接缝微表面纹理；法线只保留细微起伏，不改变建筑轮廓。 */
function microSurface(finish:SurfaceFinish){
  const cached=FIELDS.get(finish);if(cached)return cached;
  const size=96,rough=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4),height=new Float32Array(size*size);
  const tau=2*Math.PI;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,w0=Math.sin(tau*(u+2*v)+.71),w1=Math.sin(tau*(3*u-v)-.56);
    const grain=(Math.imul(Math.imul(x+29,17431)^Math.imul(y+49,19183),2654435761)>>>0)/4294967296-.5;
    const brush=Math.sin(tau*(v*19+.11*w0))*.56+Math.sin(tau*(v*36+.08*w1))*.28;
    const low=.52*w0+.37*w1+.11*Math.sin(tau*(2*u+5*v));
    let h:number,r:number;
    if(finish==='metal'){h=.66*brush+.07*grain;r=.72+.19*brush+.10*grain;}
    else if(finish==='glass'){h=.68*low+.018*grain;r=.76+.14*low+.035*grain;}
    else if(finish==='ceramic'){h=.26*low+.11*grain;r=.77+.13*low+.12*grain;}
    else{h=.25*low+.70*grain;r=finish==='wetStone'?.67+.19*low+.20*grain:.87+.055*low+.16*grain;}
    const i=y*size+x;height[i]=h;const q=Math.round(255*THREE.MathUtils.clamp(r,0,1));rough.set([255,q,255,255],i*4);
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=height[y*size+(x+1)%size]-height[y*size+(x+size-1)%size];
    const dy=height[((y+1)%size)*size+x]-height[((y+size-1)%size)*size+x];
    const mult=finish==='glass'?3.3:1.2,length=Math.hypot(dx*mult,dy*mult,1),at=(y*size+x)*4;
    normal[at]=Math.round(127.5-127.5*dx*mult/length);normal[at+1]=Math.round(127.5-127.5*dy*mult/length);
    normal[at+2]=Math.round(127.5+127.5/length);normal[at+3]=255;
  }
  /** 保持线性数据，缩小时直接使用 mip 层，避免远景金属和玻璃发生闪烁。 */
  function repeat(data:Uint8Array,label:string):THREE.CanvasTexture {
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const context=canvas.getContext('2d')!,image=context.createImageData(size,size);
    image.data.set(data);context.putImageData(image,0,0);
    const t=new THREE.CanvasTexture(canvas);t.flipY=false;t.name=finish+' · '+label;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
  }
  const result={roughnessMap:repeat(rough,'微观粗糙度'),normalMap:repeat(normal,'饰面微法线')};FIELDS.set(finish,result);return result;
}

const NAMES:Record<SurfaceFinish,string>={stone:'石灰岩、砖与砂浆',glass:'幕墙玻璃',metal:'拉丝与抛光金属',timber:'木饰面',fabric:'织物',ceramic:'釉面与烤漆',wetStone:'磨面石材与受潮石缝'};

/** 按真实饰面设置介电清漆、拉丝金属、干石材和抛光地面，导出器沿用这些标准材质参数。 */
export function architecturalMaterial(finish:SurfaceFinish,location:ProbeLocation):THREE.MeshStandardMaterial {
  const reflective=finish==='glass'||finish==='metal'||finish==='ceramic'||finish==='wetStone';
  const key=finish+'-'+(reflective?location:'shared');const cached=SURFACES.get(key);if(cached)return cached;
  const base={vertexColors:true,side:THREE.DoubleSide};let m:THREE.MeshStandardMaterial;
  if(finish==='glass')m=new THREE.MeshPhysicalMaterial({...base,roughness:.185,metalness:.22,ior:1.52,clearcoat:.76,clearcoatRoughness:.125});
  else if(finish==='metal')m=new THREE.MeshStandardMaterial({...base,roughness:.36,metalness:.78});
  else if(finish==='ceramic')m=new THREE.MeshPhysicalMaterial({...base,roughness:.34,metalness:.038,clearcoat:.56,clearcoatRoughness:.19,ior:1.51});
  else if(finish==='wetStone')m=new THREE.MeshPhysicalMaterial({...base,roughness:.47,metalness:.025,clearcoat:.27,clearcoatRoughness:.29});
  else m=new THREE.MeshStandardMaterial({...base,roughness:finish==='fabric'?.96:finish==='timber'?.70:.92,metalness:finish==='stone'?.016:.008});
  if(reflective||finish==='stone'){
    Object.assign(m,microSurface(finish));m.metalnessMap=m.roughnessMap;m.normalScale.setScalar(finish==='glass'?.19:finish==='metal'?.084:finish==='ceramic'?.12:.18);
  }
  if(reflective){m.envMap=architecturalProbe(location);m.envMapIntensity=finish==='glass'?1.18:finish==='metal'?.89:finish==='ceramic'?.68:.50;}
  m.name=NAMES[finish];m.userData.architecturalFinish=finish;SURFACES.set(key,m);return m;
}

/** 将玻璃或釉层的微表面赋给现有自定义涂层，不覆写源几何、透光量或基色。 */
export function coatArchitecturalSurface(m:THREE.MeshStandardMaterial,finish:SurfaceFinish,location:ProbeLocation,intensity:number):void{
  const source=architecturalMaterial(finish,location);
  m.roughnessMap=source.roughnessMap;m.metalnessMap=source.metalnessMap;m.normalMap=source.normalMap;m.normalScale.copy(source.normalScale);
  m.envMap=architecturalProbe(location);m.envMapIntensity=intensity;m.userData.architecturalFinish=finish;
}
