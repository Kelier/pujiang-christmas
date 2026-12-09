import * as THREE from 'three';
import {MeshPhysicalNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu';
import {bindQuayStone} from './quay-stone';
import {luminance, positionWorld, texture, uniform, vec2} from 'three/tsl';
import {planZ} from './geography';
import {copyArchitecturalNode,MODEL_LAYER,STATIC_SHADOW_LAYER} from './gpu-static-light';

type Level='street'|'hall'|'platform';
type Fixture=readonly [x:number,z:number,width:number,depth:number,tint:number,power:number];
const WIDTH=512,HEIGHT=336,WORLD_WIDTH=48,WORLD_DEPTH=36;

/** 以场景实际灯柱、商铺窗带和站台灯槽为坐标，截取每层可照到铺地的光源。 */
function fixtures(level:Level):Fixture[] {
  const list:Fixture[]=[];
  if(level==='street'){
    for(const x of [-19,-12,-4,4.4,12.7,20.5])list.push([x+.35,8.64,.10,.11,0xffc180,.96]);
    for(const [x,z,w] of [[-18.4,7.2,1.5],[-15.84,7.1,1.2],[-10.2,5.74,.85],[-3.4,6.10,1.38],[-1.05,5.96,.95],[.54,6.85,.72],[8.1,6.8,.54]]){
      list.push([x,z,w,.12,0xffa958,.92]);
    }
    for(let i=0;i<9;i++)list.push([-19.33+i*4.88,-12.34,.10,.11,0xffc785,.62]);
  }else if(level==='platform'){
    for(let i=0;i<10;i++)for(const z of [9.34,12.78]){
      const x=-20.33+i*4.52;
      if(z===9.34&&x>=-18.55&&x<=-8.50)continue;
      list.push([x,z,1.84,.09,0xc3edff,.83]);
    }
  }else{
    for(let i=0;i<17;i++){
      list.push([-21+i*2.60,10.57,.64,.095,0xffdea1,.61],[-21+i*2.60,-11.70,.62,.095,0xffe1ac,.55]);
    }
  }
  return list;
}

/** 为同一组灯具分别积分宽漫反射和窄矩形反射，只在各灯的有限半径内写入纹理。 */
function lightMap(lamps:Fixture[],soft:boolean):THREE.DataTexture {
  const radiance=new Float32Array(WIDTH*HEIGHT*3),color=new THREE.Color();
  const spread=soft?1.43:.24,reach=spread*2.8;
  for(const [x,baseZ,w,d,tint,power] of lamps){
    const z=planZ(x,baseZ);
    color.setHex(tint);
    const x0=Math.max(0,Math.floor(((x-w-reach)/WORLD_WIDTH+.5)*WIDTH));
    const x1=Math.min(WIDTH,Math.ceil(((x+w+reach)/WORLD_WIDTH+.5)*WIDTH));
    const z0=Math.max(0,Math.floor(((z-d-reach)/WORLD_DEPTH+.5)*HEIGHT));
    const z1=Math.min(HEIGHT,Math.ceil(((z+d+reach)/WORLD_DEPTH+.5)*HEIGHT));
    for(let j=z0;j<z1;j++)for(let i=x0;i<x1;i++){
      const dx=Math.max(0,Math.abs(((i+.5)/WIDTH-.5)*WORLD_WIDTH-x)-w);
      const dz=Math.max(0,Math.abs(((j+.5)/HEIGHT-.5)*WORLD_DEPTH-z)-d);
      const strength=power*Math.exp(-(dx*dx+dz*dz)/(spread*spread));
      const at=(j*WIDTH+i)*3;radiance[at]+=strength*color.r;radiance[at+1]+=strength*color.g;radiance[at+2]+=strength*color.b;
    }
  }
  const pixels=new Uint8Array(WIDTH*HEIGHT*4);
  for(let i=0;i<WIDTH*HEIGHT;i++){
    for(let c=0;c<3;c++)pixels[i*4+c]=Math.round(255*Math.min(1,radiance[i*3+c]));
    pixels[i*4+3]=255;
  }
  const map=new THREE.DataTexture(pixels,WIDTH,HEIGHT);
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}

/** 在铺地几何本身上进行受光和粗糙倒影着色，站台孔洞与弯曲岸线自然裁切光斑。 */
export function floorOptics(scene:THREE.Scene,architecture:THREE.Object3D){
  const gain=uniform(1),wet=uniform(.35),shift=uniform(vec2(0,0));
  const worldSize=vec2(WORLD_WIDTH,WORLD_DEPTH),worldUv=positionWorld.xz.div(worldSize).add(.5);
  const materials=new Map<THREE.Material,MeshStandardNodeMaterial>();
  const maps=new Map<Level,{wash:THREE.Texture;strip:THREE.Texture}>();
  const live=new THREE.Group();live.name='石面受光与局部光源倒影';scene.add(live);
  architecture.updateWorldMatrix(true,true);
  architecture.traverse(node=>{
    if(!(node instanceof THREE.Mesh)||!(node.material instanceof THREE.MeshStandardMaterial))return;
    const original=node.material,baseMap=original.map;
    if(!baseMap)return;
    let level:Level;
    if(node.name==='浦西旧花岗岩'||node.name==='浦东青灰石板')level='street';
    else if(node.name==='拼砖楼面'&&original.name==='暖色水磨石')level='hall';
    else if(node.name==='拼砖楼面'&&original.name==='冷灰候车面')level='platform';
    else return;
    let mat=materials.get(original);
    if(!mat){
      let atlas=maps.get(level);
      if(!atlas){const lamps=fixtures(level);atlas={wash:lightMap(lamps,true),strip:lightMap(lamps,false)};maps.set(level,atlas);}
      mat=copyArchitecturalNode(original);
      if(original.userData.quayStone&&mat instanceof MeshPhysicalNodeMaterial)bindQuayStone(mat);
      const albedo=texture(baseMap).rgb,street=level==='street';
      const wash=texture(atlas.wash,worldUv).rgb.mul(street?1.25:.48).mul(albedo);
      const reflectedUv=worldUv.add(shift.mul(street?1.67:level==='hall'?1.80:3.12).div(worldSize));
      const strip=texture(atlas.strip,reflectedUv).rgb;
      const polish=street?wet.mul(.20).add(.025):uniform(level==='hall'?.075:.105);
      const moisture=street&&original instanceof THREE.MeshPhysicalMaterial&&original.clearcoatMap?texture(original.clearcoatMap).r.mul(.94).add(.06):uniform(1);
      const glint=strip.mul(polish).mul(moisture).mul(luminance(albedo).mul(2.1).add(.38));
      mat.emissiveNode=albedo.mul(original.emissiveIntensity*(original.emissiveMap?1:0)).add(wash.add(glint).mul(gain));
      mat.name=original.name+' · 柔光';materials.set(original,mat);
    }
    const overlay=new THREE.Mesh(node.geometry,mat);
    overlay.matrixAutoUpdate=false;overlay.matrix.copy(node.matrixWorld);overlay.receiveShadow=true;
    overlay.layers.enable(STATIC_SHADOW_LAYER);live.add(overlay);node.layers.set(MODEL_LAYER);
  });
  const view=new THREE.Vector3();
  /** 正交机位共用观察方向；沿视角移动光源虚像，低入射角时限制粗糙反射的最远距离。 */
  function update(camera:THREE.OrthographicCamera,night:boolean,wetness:number,practical=1):void {
    camera.getWorldDirection(view);
    const slope=Math.max(.22,-view.y);
    shift.value.set(view.x/slope,view.z/slope);gain.value=(night?1:.54)*practical;wet.value=wetness;
  }
  return {update,staticRoot:live};
}
