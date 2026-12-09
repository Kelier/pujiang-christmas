import * as THREE from 'three';
import {architecturalProbe} from './architectural-surfaces';

interface StoneWeather {roughness:number;clearcoat:number;clearcoatRoughness:number;envMapIntensity:number}
interface Slab {tone:number;warmth:number;absorption:number;start:number;end:number}
const MATERIALS=new Map<string,THREE.MeshPhysicalMaterial>();
const SURFACES=new Set<StoneWeather>();
const ALBEDO=new Set<(wetness:number)=>void>();
const WIDTH=896,HEIGHT=448;
let currentWetness=.34,currentAmbient=1;

/** 将两岸共用的气象值转换为粗糙度及水膜响应；水膜仅在图集标记的低洼处可见。 */
function wetFinish(material:StoneWeather):void{
  material.roughness=1.0-.09*currentWetness;
  material.clearcoat=.20+.77*currentWetness;
  material.clearcoatRoughness=.72-.45*currentWetness;
  material.envMapIntensity=(.42+.22*currentWetness)*currentAmbient;
}

/** 注册标准材质或 WebGPU 地面副本，共用同一幅随天气变化的石面。 */
export function bindQuayStone(material:THREE.Material & StoneWeather):void{
  if(SURFACES.has(material))return;
  SURFACES.add(material);wetFinish(material);
  material.addEventListener('dispose',()=>SURFACES.delete(material));
}

/** 同步可导出石材和运行时地面的天气，保持干板、潮边、砂浆各自的反射宽度。 */
export function setQuayWetness(value:number,ambient=1):void{
  if(!Number.isFinite(value))return;
  const next=THREE.MathUtils.clamp(value,0,1);const moistureChanged=next!==currentWetness;
  if(!moistureChanged&&ambient===currentAmbient)return;
  currentAmbient=ambient;
  currentWetness=next;
  for(const material of SURFACES)wetFinish(material);
  if(moistureChanged)for(const update of ALBEDO)update(next);
}

/** 整数网格上的确定性矿物与石料变化，不依赖图片或网络。 */
function grain(x:number,y:number,seed:number):number{
  let n=Math.imul(x+101,0x1e35a7bd)^Math.imul(y-37,0x51ed270b)^Math.imul(seed,0x2c1b3c6d);
  n=Math.imul(n^(n>>>15),0x85ebca6b);
  return ((n^(n>>>13))>>>0)/4294967296;
}

/** 在周期噪声网格内作平滑插值，接缝处连续，远近层次由不同的晶粒尺度形成。 */
function mottling(width:number,height:number,columns:number,rows:number,seed:number):(x:number,y:number)=>number{
  const grid=new Float32Array((columns+1)*(rows+1));
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++)grid[j*(columns+1)+i]=grain(i%columns,j%rows,seed);
  const xs=new Uint16Array(width),ys=new Uint16Array(height),fx=new Float32Array(width),fy=new Float32Array(height);
  for(let i=0;i<width;i++){const t=i*columns/width;xs[i]=Math.floor(t);const f=t-xs[i];fx[i]=f*f*(3-2*f);}
  for(let i=0;i<height;i++){const t=i*rows/height,base=Math.floor(t),f=t-base;ys[i]=base*(columns+1);fy[i]=f*f*(3-2*f);}
  return (x,y)=>{const i=ys[y]+xs[x],j=i+columns+1,a=grid[i]+fx[x]*(grid[i+1]-grid[i]),b=grid[j]+fx[x]*(grid[j+1]-grid[j]);return a+fy[y]*(b-a);};
}

/** 错缝铺装使用长短石料和三档板宽，行内编号及砂浆槽在整个纹理边界连续。 */
function slabRows(east:boolean,width:number):{shift:number;slabs:Slab[];indices:Uint8Array}[]{
  return Array.from({length:9},(_,row)=>{
    const count=(east?10:11)+Math.round(2*grain(row,5,14)),slabs:Slab[]=[],indices=new Uint8Array(width);
    const lengths=Array.from({length:count},(_,col)=>[.81,1.00,1.23][Math.floor(3*grain(row,col,29))]);
    const total=lengths.reduce((sum,n)=>sum+n,0),shift=Math.round(width/count*((row%2)*.49+.18*grain(7,row,3)));
    let at=0;
    for(let col=0;col<count;col++){
      const end=col===count-1?width:at+Math.round(lengths[col]*width/total);
      slabs.push({start:at,end,tone:grain(col,row,91)-.5,warmth:grain(col,row,125)-.5,absorption:grain(col,row,203)});
      indices.fill(col,at,end);at=end;
    }
    return {slabs,indices,shift};
  });
}

/** 由几个沿接缝伸展的积水洼地形成稀疏潮斑。石面局部暗化，砂浆吸水后仍呈漫反射。 */
function dampField(east:boolean,width:number,height:number):Float32Array{
  const mask=new Float32Array(width*height),cloud=mottling(width,height,18,11,east?48:57);
  const pools=east?[[.085,.75,.17,.112,.45],[.53,.25,.15,.125,-.58],[.82,.54,.10,.125,.28]]:
    [[.065,.43,.15,.132,-.47],[.42,.86,.18,.115,.66],[.79,.17,.12,.11,-.7]];
  for(const [cx,cy,rx,ry,skew] of pools){
    const mutX=Math.ceil((rx+.77*ry)*width),mutY=Math.ceil(1.38*ry*height),mx=Math.round(cx*width),my=Math.round(cy*height);
    for(let j=-mutY;j<=mutY;j++)for(let i=-mutX;i<=mutX;i++){
      const x=(mx+i+width)%width,y=(my+j+height)%height,dx=i/width,dy=j/height;
      const d=((dx+skew*dy)/rx)**2+(dy/ry)**2;
      const q=THREE.MathUtils.smoothstep(1.19-d+(cloud(x,y)-.5)*.79,0,1);const k=y*width+x;
      mask[k]=Math.max(mask[k],q);
    }
  }
  return mask;
}

/** 按统一铺装 UV 生成漫反射、切线空间法线，以及一张共用的粗糙度与水膜图。 */
function stoneTextures(east:boolean,cap:boolean):{map:THREE.CanvasTexture;normal:THREE.CanvasTexture;surface:THREE.CanvasTexture}{
  const width=cap?384:WIDTH,height=cap?192:HEIGHT,seed=east?71:109;
  const rows=slabRows(east,width),wet=dampField(east,width,height);
  const crystals=mottling(width,height,Math.round(width*.31),Math.round(height*.31),seed);
  const mineral=mottling(width,height,35,21,seed+8),cloud=mottling(width,height,9,7,seed+13);
  const base=new Uint8ClampedArray(width*height*4),normal=new Uint8ClampedArray(base.length),packed=new Uint8ClampedArray(base.length);
  const relief=new Float32Array(width*height);
  const tint=east?(cap?[158,155,142]:[112,119,120]):(cap?[166,155,134]:[126,119,105]);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,row=Math.floor((y+.5)*rows.length/height),line=rows[row];
    const localX=(x+line.shift)%width,slab=line.slabs[line.indices[localX]],v=(y+.5)*rows.length/height-row;
    const speck=grain(x,y,seed),mineralMix=mineral(x,y),vein=cloud(x,y),quartz=crystals(x,y);
    const yDist=(.5-Math.abs(v-.5))*height/rows.length;
    const edge=cap?9:Math.min(yDist,localX-slab.start+.5,slab.end-localX-.5)*1024/width+(quartz-.5)*.77;
    const face=THREE.MathUtils.smoothstep(edge,.14,1.92),bevel=THREE.MathUtils.smoothstep(edge,.4,2.85);
    const damp=wet[i]*(cap?.74:.79+.27*slab.absorption);
    const pores=THREE.MathUtils.smoothstep(.28-quartz,0,.19),fleck=THREE.MathUtils.smoothstep(quartz,.72,.94);
    const body=(cap?0:slab.tone*21)+(mineralMix-.5)*11+(vein-.5)*7.5+(speck-.5)*9+8.2*fleck-11*pores;
    const inner=body-damp*4;
    const rim=(1-THREE.MathUtils.smoothstep(edge,1.8,3.8))*face;
    const mortar=(east?72:76)+(mineralMix-.5)*11-damp*13;
    const warmth=cap?0:4.8*slab.warmth;
    for(let c=0;c<3;c++){
      const color=tint[c]+inner+rim*3.7+(c===0?warmth:c===2?-warmth:0);
      base[i*4+c]=mortar+face*(color-mortar);
    }
    base[i*4+3]=255;
    relief[i]=.92*bevel+.14*(quartz-.5)+.057*(speck-.5)+.046*(mineralMix-.5)-.11*pores;
    const roughDry=(cap?.79:.83+.044*slab.absorption)+.084*(mineralMix-.5)+.081*(speck-.5);
    const rough=THREE.MathUtils.lerp(.96,roughDry-damp*(cap?.34:.39),face);
    // R 为水膜覆盖，G 为微表面粗糙度，B 保持非金属工作流的中性值。GLB 可直接共享同一张图。
    packed[i*4]=255*face*Math.max(0,damp-.032);
    packed[i*4+1]=255*rough;packed[i*4+2]=255;packed[i*4+3]=255;
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,dx=(relief[y*width+(x+1)%width]-relief[y*width+(x+width-1)%width])*.53;
    const dy=(relief[((y+1)%height)*width+x]-relief[((y+height-1)%height)*width+x])*.53;
    const l=1/Math.hypot(dx,dy,1);
    normal[i*4]=127.5*(1-dx*l);normal[i*4+1]=127.5*(1+dy*l);normal[i*4+2]=127.5*(1+l);normal[i*4+3]=255;
  }
  /** 同一组图共享采样坐标和缩小过滤，可直接嵌入动画 GLB。 */
  function texture(data:Uint8ClampedArray,title:string):THREE.CanvasTexture{
    const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d')!,im=ctx.createImageData(width,height);im.data.set(data);ctx.putImageData(im,0,0);
    const t=new THREE.CanvasTexture(c);t.name=(east?'陆家嘴':'外滩')+' · '+title;t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.repeat.set(cap?1:4,cap?1:east?2:2.55);t.anisotropy=8;return t;
  }
  const map=texture(base,'石料矿纹');map.colorSpace=THREE.SRGBColorSpace;
  const image=map.image as HTMLCanvasElement,ctx=image.getContext('2d')!;
  const dry=document.createElement('canvas'),damp=document.createElement('canvas');
  dry.width=damp.width=width;dry.height=damp.height=height;
  dry.getContext('2d')!.drawImage(image,0,0);
  const dc=damp.getContext('2d')!,saturated=dc.createImageData(width,height);saturated.data.set(base);
  for(let i=0;i<base.length;i+=4){
    const darkening=1-packed[i]/255*(cap?.25:.30);
    for(let c=0;c<3;c++)saturated.data[i+c]=base[i+c]*darkening;
  }
  dc.putImageData(saturated,0,0);
  /** 只在天气切换时混合两张漫反射端点。所有模型共用一份纹理上传，砂浆和干板的亮度稳定。 */
  function wetColor(wetness:number):void{
    ctx.globalAlpha=1;ctx.drawImage(dry,0,0);
    ctx.globalAlpha=.24+.76*wetness;ctx.drawImage(damp,0,0);ctx.globalAlpha=1;map.needsUpdate=true;
  }
  ALBEDO.add(wetColor);wetColor(currentWetness);map.addEventListener('dispose',()=>ALBEDO.delete(wetColor));
  return {map,normal:texture(normal,'磨面和砂浆槽法线'),surface:texture(packed,'局部水膜与粗糙度')};
}

/** 浦东的冷灰火烧板、外滩的暖灰旧花岗和栏杆压顶使用各自的料色与标准物理材质。 */
export function quayStone(east:boolean,cap=false):THREE.MeshPhysicalMaterial{
  const key=(east?'east':'west')+(cap?'cap':'walk'),previous=MATERIALS.get(key);if(previous)return previous;
  const {map,normal,surface}=stoneTextures(east,cap);
  const m=new THREE.MeshPhysicalMaterial({map,normalMap:normal,roughnessMap:surface,metalnessMap:surface,
    metalness:0,ior:1.47,specularIntensity:.72,clearcoatMap:surface,clearcoatRoughnessMap:surface,
    envMap:architecturalProbe(east?'river':'street'),normalScale:new THREE.Vector2(.76,.76)});
  m.name=(east?'江岸磨面青石':'旧花岗岩 · 错缝')+(cap?' · 压顶':'');m.userData.quayStone=true;
  MATERIALS.set(key,m);bindQuayStone(m);return m;
}
