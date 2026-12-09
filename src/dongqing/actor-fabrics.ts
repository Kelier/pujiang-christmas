import * as THREE from 'three';
import {MeshPhysicalNodeMaterial} from 'three/webgpu';
import type NodeBuilder from 'three/src/nodes/core/NodeBuilder.js';
import {anisotropyB,anisotropyT,normalView,select,texture,vec3} from 'three/tsl';

export type ActorSurface='wool'|'cotton'|'skin'|'hair'|'leather'|'nylon'|'canopy'|'rubber'|'hardware'|'glass'|'paper'|'screen';
interface Finish {
  slot:number; rough:number; metal:number; specular:number; varnish:number;
  fuzz:number; fibre:number; grain:number;
}
const FINISHES:Record<ActorSurface,Finish>={
  wool:    {slot:0,rough:.88,metal:0,specular:.26,varnish:0,fuzz:.29,fibre:.17,grain:.082},
  cotton:  {slot:1,rough:.82,metal:0,specular:.30,varnish:0,fuzz:.18,fibre:.128,grain:.041},
  skin:    {slot:2,rough:.57,metal:0,specular:.47,varnish:.018,fuzz:0,fibre:0,grain:.055},
  hair:    {slot:3,rough:.405,metal:0,specular:.66,varnish:.035,fuzz:0,fibre:.225,grain:.052},
  leather: {slot:4,rough:.34,metal:0,specular:.96,varnish:.28,fuzz:0,fibre:0,grain:.16},
  nylon:   {slot:5,rough:.57,metal:0,specular:.61,varnish:.10,fuzz:.073,fibre:.084,grain:.032},
  canopy:  {slot:6,rough:.27,metal:0,specular:.92,varnish:.63,fuzz:0,fibre:.065,grain:.025},
  rubber:  {slot:7,rough:.75,metal:0,specular:.44,varnish:0,fuzz:0,fibre:0,grain:.13},
  hardware:{slot:8,rough:.27,metal:.79,specular:1,varnish:.06,fuzz:0,fibre:.04,grain:.028},
  glass:   {slot:9,rough:.115,metal:0,specular:1,varnish:.82,fuzz:0,fibre:0,grain:.006},
  screen:  {slot:11,rough:.35,metal:0,specular:.48,varnish:.06,fuzz:0,fibre:0,grain:.008},
  paper:   {slot:10,rough:.67,metal:0,specular:.36,varnish:0,fuzz:.075,fibre:.07,grain:.045},
};
const TILE=64,COLS=4,ROWS=3,GUTTER=4,TAU=Math.PI*2,MAX_UV=65535;
let shared:THREE.MeshPhysicalMaterial|undefined;

/** 以每个裁片自身的 UV 铺开材质，不随身体的走动、转向或形变漂移。 */
export function writeActorUv(out:number[],surface:ActorSurface,u:number,v:number):void{
  const slot=FINISHES[surface].slot,span=TILE-2*GUTTER-1;
  const x=(slot%COLS)*TILE+GUTTER+.5+THREE.MathUtils.clamp(u,0,1)*span;
  const y=Math.floor(slot/COLS)*TILE+GUTTER+.5+THREE.MathUtils.clamp(v,0,1)*span;
  out.push(Math.round(x*MAX_UV/(COLS*TILE)),Math.round(y*MAX_UV/(ROWS*TILE)));
}

/** 确定性的皮纹与纱线颗粒，各级贴图可在 GLB 导出时完整嵌入。 */
function grain(x:number,y:number,slot:number):number{
  let h=(Math.imul(x+71,1619)^Math.imul(y+83,31337)^Math.imul(slot+1,6971))>>>0;
  h=Math.imul(h^(h>>>13),0x85ebca6b)>>>0;return (h^(h>>>16))>>>0;
}

/** 图集数据全部由可复现的表面参数生成；外层四像素延拓可防止缩小时材质相互串色。 */
function makeMaps():{surface:THREE.DataTexture;normal:THREE.DataTexture;fuzz:THREE.DataTexture;direction:THREE.DataTexture;display:THREE.DataTexture}{
  const width=COLS*TILE,height=ROWS*TILE;
  const surface=new Uint8Array(width*height*4),normals=new Uint8Array(surface.length),fuzz=new Uint8Array(surface.length),direction=new Uint8Array(surface.length);
  const display=new Uint8Array(surface.length);
  for(const [key,f] of Object.entries(FINISHES)){
    const velvet=new THREE.Color(.94*f.fuzz,.89*f.fuzz,.82*f.fuzz).convertLinearToSRGB();
    for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
      const u=THREE.MathUtils.clamp(x,GUTTER,TILE-1-GUTTER),v=THREE.MathUtils.clamp(y,GUTTER,TILE-1-GUTTER);
      const hash=grain(u,v,f.slot),noise=(hash&255)/127.5-1;
      // 棉斜纹沿对角交织；密织尼龙有较稀的防撕格，纤维高光宽于涂层伞布。
      const axis=key==='hair'?(u+.055*v)*.19:key==='cotton'?(u*.118+v*.171):(u*.21+v*.037);
      const weft=key==='cotton'?v*.19-u*.151:v*.24-u*.032;
      const ripstop=key==='nylon'?.026*(Math.cos(u*TAU/11)**8+Math.cos(v*TAU/13)**8):0;
      const warp=Math.sin(axis*TAU),cross=Math.sin(weft*TAU);
      const dx=f.fibre*warp*(key==='hair'?1:.57)+f.grain*noise;
      const dy=f.fibre*cross*(key==='hair'?.055:.38)+f.grain*((hash>>>9&255)/127.5-1);
      const a=4*((Math.floor(f.slot/COLS)*TILE+y)*width+(f.slot%COLS)*TILE+x);
      if(key==='screen'){
        // 小尺寸夜间界面只留几笔文字和卡片，在线性空间峰值约 0.26，低于街灯的光晕门槛。
        const sx=(u-GUTTER)/(TILE-2*GUTTER-1),sy=(v-GUTTER)/(TILE-2*GUTTER-1);
        const line=(sy>.68&&sy<.73&&sx>.14&&sx<.55)||(sy>.49&&sy<.515&&sx>.14&&sx<.78)
          ||(sy>.40&&sy<.426&&sx>.14&&sx<.62);
        const card=sx>.10&&sx<.88&&sy>.29&&sy<.60;
        display.set(line?[116,134,137,255]:card?[66,84,90,255]:[50,70,79,255],a);
      }else display[a+3]=255;
      surface[a]=Math.round(255*f.varnish);
      surface[a+1]=Math.round(255*THREE.MathUtils.clamp(f.rough+ripstop+(noise*.39+warp*.28+cross*.18)*f.grain,.075,.98));
      surface[a+2]=Math.round(255*f.metal);surface[a+3]=Math.round(255*f.specular);
      const inv=1/Math.hypot(dx,dy,1);
      normals[a]=Math.round(127.5*(1+dx*inv));normals[a+1]=Math.round(127.5*(1+dy*inv));normals[a+2]=Math.round(127.5*(1+inv));normals[a+3]=255;
      // 接近掠射角时，羊毛的绒面反射宽且带暖灰色；涂层和皮肤不会获得同一圈绒光。
      fuzz[a]=Math.round(255*velvet.r);fuzz[a+1]=Math.round(255*velvet.g);fuzz[a+2]=Math.round(255*velvet.b);
      fuzz[a+3]=key==='wool'?220:191;
      // RG 表达纤维在切平面内的方向，B 控制反射的拉长程度，五金形成细刷纹。
      const angle=key==='hair'?1.39+.18*Math.sin(u*.073+v*.052):key==='hardware'?.06:1.54;
      direction[a]=Math.round(127.5*(1+Math.cos(angle)));direction[a+1]=Math.round(127.5*(1+Math.sin(angle)));
      direction[a+2]=key==='hair'?198:key==='hardware'?117:key==='nylon'?32:key==='canopy'?36:0;direction[a+3]=255;
    }
  }
  /** 数据纹理和色彩纹理使用各自的色彩空间，法线和粗糙度不会经过伽马变换。 */
  function map(array:Uint8Array<ArrayBuffer>,name:string,color=false):THREE.DataTexture{
    const texture=new THREE.DataTexture(array,width,height);texture.name=name;
    texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
    texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
  }
  // 单独的发光通道使用双线性与延拓边界，最远视角也不会将屏幕的能量滤入相邻的纸袋槽。
  const screen=map(display,'人物 · 手机正面夜间显示',true);screen.generateMipmaps=false;screen.minFilter=THREE.LinearFilter;
  return {display:screen,surface:map(surface,'衣料 · 涂层 / 粗糙度 / 金属 / 镜面'),normal:map(normals,'衣料 · 编织、发丝与皮纹切线法线'),fuzz:map(fuzz,'衣料 · 绒毛色与粗糙度',true),direction:map(direction,'衣料 · 发流与拉丝方向')};
}

/** 共用图集驱动一套可导出的物理着色器；衣领、皮肤、鞋面、伞片无需拆成额外绘制批次。 */
export function actorMaterial():THREE.MeshPhysicalMaterial{
  if(shared)return shared;
  const maps=makeMaps();
  shared=new THREE.MeshPhysicalMaterial({
    emissive:0xffffff,emissiveMap:maps.display,
    vertexColors:true,side:THREE.DoubleSide,roughness:1,metalness:1,roughnessMap:maps.surface,metalnessMap:maps.surface,
    specularIntensity:1,specularIntensityMap:maps.surface,
    clearcoat:1,clearcoatMap:maps.surface,clearcoatRoughness:.77,clearcoatRoughnessMap:maps.surface,
    sheen:1,sheenColor:'#ffffff',sheenColorMap:maps.fuzz,sheenRoughness:1,sheenRoughnessMap:maps.fuzz,
    normalMap:maps.normal,normalScale:new THREE.Vector2(.52,.52),anisotropy:.77,anisotropyMap:maps.direction,ior:1.47,
  });
  shared.name='行人 · 羊毛、棉、皮肤、发丝、皮革与伞布';
  return shared;
}

/** 让法线贴图保持裁片的纹理比例，镜面计算则使用两个单位正交方向。 */
class CrowdPhysicalMaterial extends MeshPhysicalNodeMaterial{
  /** 在图集方向已旋转到视空间后修正切线长度，窄小包边、鞋尖和手机背壳不会放大高光。 */
  override setupVariants(builder:NodeBuilder):void{
    super.setupVariants(builder);
    if(!this.useAnisotropy)return;
    const n=normalView.normalize();
    const tangent=anisotropyT.sub(n.mul(anisotropyT.dot(n))).toVar();
    const ref=select(n.z.abs().lessThan(.90),vec3(0,0,1),vec3(0,1,0));
    const t=select(tangent.dot(tangent).greaterThan(.00000001),tangent,n.cross(ref)).normalize().toVar();
    const b=n.cross(t),handedness=select(b.dot(anisotropyB).lessThan(0),-1,1);
    anisotropyB.assign(b.mul(handedness));anisotropyT.assign(t);
  }
}

/** 原生后端沿用导出材质的物理参数和图集，步态着色器仅接管顶点位置和姿态法线。 */
export function gpuActorMaterial():MeshPhysicalNodeMaterial{
  const src=actorMaterial();
  const material=new CrowdPhysicalMaterial({
    emissive:src.emissive,emissiveMap:src.emissiveMap,
    vertexColors:true,side:src.side,roughness:src.roughness,metalness:src.metalness,roughnessMap:src.roughnessMap,metalnessMap:src.metalnessMap,
    specularIntensity:src.specularIntensity,specularIntensityMap:src.specularIntensityMap,clearcoat:src.clearcoat,clearcoatMap:src.clearcoatMap,
    clearcoatRoughness:src.clearcoatRoughness,clearcoatRoughnessMap:src.clearcoatRoughnessMap,sheen:src.sheen,sheenColor:src.sheenColor,
    sheenColorMap:src.sheenColorMap,sheenRoughness:src.sheenRoughness,sheenRoughnessMap:src.sheenRoughnessMap,normalMap:src.normalMap,
    normalScale:src.normalScale,anisotropy:src.anisotropy,anisotropyMap:src.anisotropyMap,ior:src.ior,
  });
  // 图集中 R 是涂层用量，G 才是粗糙度。明确选 G，匹配 WebGL 与 glTF 的涂层通道约定。
  if(src.clearcoatRoughnessMap)material.clearcoatRoughnessNode=texture(src.clearcoatRoughnessMap).g.mul(src.clearcoatRoughness);
  return material;
}
