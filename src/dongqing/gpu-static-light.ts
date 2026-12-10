import {CONCOURSE_SLAB,STREET_SLAB} from './light-levels';
import * as THREE from 'three';
import {MeshPhysicalNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu';
import {attribute,cameraViewMatrix,float,int,lights,materialColor,materialEmissive,materialRoughness,normalView,positionViewDirection,positionWorld,specularColor,uniform,uniformArray,varying,vec3,vec4} from 'three/tsl';
import {CITY_LAMPS} from './city-light-sources';
import {planZ} from './geography';

/** 原分件在导出层保留完整层级、可见性与原材质。 */
export const MODEL_LAYER = 30;
export const STATIC_SHADOW_LAYER = 1;
const CELL_SIZE = 3;
const LIGHT_SCALE = 4;
const ATLAS_SIZE = 2048;
const PADDING = 3;

type StaticMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>;
interface Lamp {id:number;x:number;y:number;z:number;color:THREE.Color;power:number;rangeSq:number;}
interface Rect {x:number;y:number;width:number;height:number;}
interface Atlas {entries:Map<THREE.Texture, Rect>;material:THREE.MeshBasicMaterial;height:number;}
interface Batch {meshes:StaticMesh[];vertices:number;indices:number;material:THREE.Material;atlas?:Atlas;glow:boolean;baked:boolean;}

/** 将地表和两层地铁的灯分槽，顶点只需遍历实际可及的灯。 */
function lightField():Map<number,Lamp[]> {
  const grid=new Map<number,Lamp[]>();
  for(const [i,[x,y,nativeZ,tint,power,range]] of CITY_LAMPS.entries()){
    const z=planZ(x,nativeZ),lamp={id:i+1,x,y,z,color:new THREE.Color(tint),power,rangeSq:range*range};
    for(let i=Math.floor((x-range)/CELL_SIZE);i<=Math.floor((x+range)/CELL_SIZE);i++){
      for(let j=Math.floor((y-range)/CELL_SIZE);j<=Math.floor((y+range)/CELL_SIZE);j++){
        for(let k=Math.floor((z-range)/CELL_SIZE);k<=Math.floor((z+range)/CELL_SIZE);k++){
          const key=fieldKey(i,j,k),slot=grid.get(key);
          if(slot)slot.push(lamp);else grid.set(key,[lamp]);
        }
      }
    }
  }
  return grid;
}
/** 小城边界内的网格索引，三个轴分占独立的整数区间。 */
function fieldKey(i:number,j:number,k:number):number {return (i+48)*16384+(j+48)*128+k+48;}

/** 在世界坐标中把各色灯的余弦响应和二次方衰减折入漫反射。 */
function bakeVertex(grid:Map<number,Lamp[]>,p:THREE.Vector3,n:THREE.Vector3,color:THREE.Color,out:Uint8Array,at:number):void {
  const lamps=grid.get(fieldKey(Math.floor(p.x/CELL_SIZE),Math.floor(p.y/CELL_SIZE),Math.floor(p.z/CELL_SIZE)));
  if(!lamps)return;
  let r=0,g=0,b=0,strongest=0;
  for(const lamp of lamps){
    // 不允许街灯照穿地板；站厅与站台之间只保留同层灯具的贡献。
    if((p.y<STREET_SLAB)!==(lamp.y<STREET_SLAB)||(p.y<CONCOURSE_SLAB)!==(lamp.y<CONCOURSE_SLAB))continue;
    const dx=lamp.x-p.x,dy=lamp.y-p.y,dz=lamp.z-p.z,d2=dx*dx+dy*dy+dz*dz;
    if(d2>=lamp.rangeSq)continue;
    const falloff=1-(d2/lamp.rangeSq)**2;
    const facing=Math.max(0,(dx*n.x+dy*n.y+dz*n.z)/Math.sqrt(d2+.001));
    const weight=lamp.power*falloff*falloff*(.13+.87*facing)/(Math.PI*(d2+.50));
    if(weight>strongest){strongest=weight;out[at+3]=lamp.id;}
    r+=weight*lamp.color.r;g+=weight*lamp.color.g;b+=weight*lamp.color.b;
  }
  // 平方根编码保留暗砖上的暖色，节点解码后再按昼夜调节强度。
  out[at]=Math.round(255*Math.sqrt(Math.min(1,r*color.r/LIGHT_SCALE)));
  out[at+1]=Math.round(255*Math.sqrt(Math.min(1,g*color.g/LIGHT_SCALE)));
  out[at+2]=Math.round(255*Math.sqrt(Math.min(1,b*color.b/LIGHT_SCALE)));
}

/** 使用 Three 自身的复制规则保留全部 PBR 纹理、纹理变换、清漆和镜面参数。 */
export function copyArchitecturalNode(source:THREE.MeshStandardMaterial):MeshStandardNodeMaterial {
  if(source instanceof THREE.MeshPhysicalMaterial){
    const result=new MeshPhysicalNodeMaterial();THREE.MeshPhysicalMaterial.prototype.copy.call(result,source);return result;
  }
  const result=new MeshStandardNodeMaterial();THREE.MeshStandardMaterial.prototype.copy.call(result,source);return result;
}

/** 烘焙的灯号在顶点阶段取回真实灯位；片元用当前视线、微法线及粗糙度计算一个 GGX 镜面波瓣。 */
function practicalHighlight(){
  const positions=[new THREE.Vector4()],colors=[new THREE.Vector4()];
  for(const [x,y,z,tint,power,range] of CITY_LAMPS){
    positions.push(new THREE.Vector4(x,y,planZ(x,z),power));const c=new THREE.Color(tint);
    colors.push(new THREE.Vector4(c.r,c.g,c.b,1/(range*range)));
  }
  const id=int(attribute<'vec4'>('lampFlux','vec4').w.mul(255).round());
  const bulb=varying(uniformArray<'vec4'>(positions,'vec4').element(id)),tint=varying(uniformArray<'vec4'>(colors,'vec4').element(id));
  const delta=bulb.xyz.sub(positionWorld),distance2=delta.dot(delta).max(.001);
  const incoming=cameraViewMatrix.mul(vec4(delta,0)).xyz.normalize(),halfVector=incoming.add(positionViewDirection).normalize();
  const nh=normalView.dot(halfVector).clamp(0,1),nl=normalView.dot(incoming).clamp(0,1),nv=normalView.dot(positionViewDirection).clamp(.05,1);
  const rough=float(materialRoughness).clamp(.14,.9),a2=rough.pow(4).max(.00045),k=rough.add(1).pow(2).mul(.125);
  const distribution=a2.div(nh.pow(2).mul(a2.sub(1)).add(1).pow(2).mul(Math.PI));
  const visibility=nl.div(nl.mul(k.oneMinus()).add(k).mul(nv.mul(k.oneMinus()).add(k)).mul(4));
  const fresnel=specularColor.rgb.add(vec3(1).sub(specularColor.rgb).mul(halfVector.dot(positionViewDirection).clamp(0,1).oneMinus().pow(5)));
  const attenuation=distance2.mul(tint.w).pow(2).oneMinus().clamp(0,1).pow(2).div(distance2.add(.5));
  return fresnel.mul(distribution).mul(visibility).mul(tint.rgb).mul(bulb.w).mul(attenuation).mul(.68).min(vec3(3.4));
}

/** 为每块招牌保留原 Canvas 画布，将同一图集的标牌压入一次绘制。 */
function signAtlases(meshes:StaticMesh[]):Map<THREE.Texture,Atlas> {
  const images=new Map<THREE.Texture,HTMLCanvasElement>();
  for(const {material} of meshes){const tex=material.map;if(tex&&tex.image instanceof HTMLCanvasElement)images.set(tex,tex.image);}
  const result=new Map<THREE.Texture,Atlas>();
  let entries=new Map<THREE.Texture,Rect>(),x=PADDING,y=PADDING,row=0;
  /** 每页按实际行数裁高；描边外的留白隔开相邻文字的 mip 采样。 */
  function finishPage():void {
    if(!entries.size)return;
    const height=Math.min(ATLAS_SIZE,THREE.MathUtils.ceilPowerOfTwo(y+row+PADDING));
    const canvas=document.createElement('canvas');canvas.width=ATLAS_SIZE;canvas.height=height;
    const ctx=canvas.getContext('2d')!;
    for(const [tex,rect] of entries){
      const image=images.get(tex)!;ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height);
      // 不透明纸的边缘向外复制，缩小时不会出现一圈透明线。
      ctx.drawImage(image,0,0,image.width,1,rect.x,rect.y-PADDING,rect.width,PADDING);
      ctx.drawImage(image,0,image.height-1,image.width,1,rect.x,rect.y+rect.height,rect.width,PADDING);
      ctx.drawImage(image,0,0,1,image.height,rect.x-PADDING,rect.y,PADDING,rect.height);
      ctx.drawImage(image,image.width-1,0,1,image.height,rect.x+rect.width,rect.y,PADDING,rect.height);
    }
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    const material=new THREE.MeshBasicMaterial({map,vertexColors:true,alphaTest:.15,side:THREE.DoubleSide,color:new THREE.Color().setScalar(2)});
    const atlas={entries,material,height};for(const tex of entries.keys())result.set(tex,atlas);
    entries=new Map();x=PADDING;y=PADDING;row=0;
  }
  for(const [tex,image] of [...images].sort((a,b)=>b[1].height-a[1].height)){
    const scale=Math.min(1,1024/image.width,512/image.height),width=Math.ceil(image.width*scale),height=Math.ceil(image.height*scale);
    if(x+width+PADDING>ATLAS_SIZE){x=PADDING;y+=row+2*PADDING;row=0;}
    if(y+height+PADDING>ATLAS_SIZE)finishPage();
    entries.set(tex,{x,y,width,height});x+=width+2*PADDING;row=Math.max(row,height);
  }
  finishPage();return result;
}

/** 对原始人群及动态列车的三字节颜色补齐 Alpha，满足 WebGPU 顶点步长对齐。 */
export function alignGpuColors(world:THREE.Object3D):void {
  const aligned=new Map<THREE.BufferAttribute,THREE.BufferAttribute>();
  world.traverse(node=>{
    if(!(node instanceof THREE.Mesh)||!node.layers.isEnabled(0)||!node.visible)return;
    const geometry=node.geometry as THREE.BufferGeometry,color=geometry.getAttribute('color');
    if(!(color instanceof THREE.BufferAttribute)||color.itemSize!==3||!color.normalized||!(color.array instanceof Uint8Array))return;
    let attr=aligned.get(color);
    if(!attr){const rgba=new Uint8Array(color.count*4),rgb=color.array;
      for(let i=0,j=0;i<rgb.length;i+=3,j+=4){rgba[j]=rgb[i];rgba[j+1]=rgb[i+1];rgba[j+2]=rgb[i+2];rgba[j+3]=255;}
      attr=new THREE.Uint8BufferAttribute(rgba,4,true);aligned.set(color,attr);
    }
    geometry.setAttribute('color',attr);
  });
}

/** 只接收有固定拓扑且没有混合/变形的几何，保留水与道路自己的着色和动态状态。 */
function staticMeshes(roots:THREE.Object3D[]):StaticMesh[] {
  const meshes:StaticMesh[]=[];
  for(const root of roots){root.updateWorldMatrix(true,true);root.traverseVisible(node=>{
    if(!(node instanceof THREE.Mesh)||node instanceof THREE.InstancedMesh||node instanceof THREE.SkinnedMesh||node.morphTargetInfluences?.length)return;
    const m=node.material;
    if(Array.isArray(m)||m.transparent||!node.geometry.attributes.position||!node.geometry.attributes.normal)return;
    // 自定义切线或第二组 UV 必须保留在其原网格，避免合批压掉独立贴图坐标。
    if(node.geometry.hasAttribute('tangent')||node.geometry.hasAttribute('uv1')||node.geometry.hasAttribute('uv2'))return;
    if(m instanceof THREE.MeshStandardMaterial&&m.vertexColors&&!m.map || m instanceof THREE.MeshBasicMaterial&&(m.vertexColors&&!m.map||m.map?.image instanceof HTMLCanvasElement&&m.alphaTest===.15))meshes.push(node as StaticMesh);
  });}
  return meshes;
}

/** 复写一次世界顶点和逆转置法线；区域分批保留近景视锥剔除能力。 */
export function buildCityBatches(scene:THREE.Scene,roots:THREE.Object3D[],skyLights?:THREE.Light[]) {
  const meshes=staticMeshes(roots),atlases=signAtlases(meshes.filter(m=>m.material instanceof THREE.MeshBasicMaterial&&m.material.map)),grid=skyLights?lightField():null;
  const weight=uniform(1),flux=attribute<'vec4'>('lampFlux','vec4').rgb,skyLighting=skyLights?lights(skyLights):null,highlight=skyLights?practicalHighlight():null;
  const surfaces=new Map<THREE.Material,THREE.Material>(),batches=new Map<string,Batch>();
  const windowLight=new THREE.MeshBasicMaterial({vertexColors:true,color:new THREE.Color().setScalar(4),side:THREE.DoubleSide});
  const p=new THREE.Vector3(),n=new THREE.Vector3(),sourceColor=new THREE.Color(),normalMatrix=new THREE.Matrix3();
  const runtime=new THREE.Group();runtime.name='街区 · 分区渲染';scene.add(runtime);
  for(const mesh of meshes){
    const source=mesh.material,atlas=source.map?atlases.get(source.map):undefined;
    const glow=source instanceof THREE.MeshBasicMaterial&&!atlas,baked=source instanceof THREE.MeshStandardMaterial;
    let surface=atlas?.material??(glow?windowLight:surfaces.get(source));
    if(!surface&&source instanceof THREE.MeshStandardMaterial){
      if(!skyLighting||!highlight){
        surface=source;
      }else{
        const m=copyArchitecturalNode(source),diffuse=flux.mul(flux).mul(LIGHT_SCALE).mul(vec3(materialColor));
        const reflect=source.roughness<.61;
        m.lightsNode=skyLighting;m.emissiveNode=vec3(materialEmissive).add((reflect?diffuse.add(highlight):diffuse).mul(weight));
        surface=m;
      }
      surfaces.set(source,surface);
    }
    if(!surface)continue;
    mesh.geometry.computeBoundingBox();mesh.geometry.boundingBox!.getCenter(p).applyMatrix4(mesh.matrixWorld);
    const zone=`${p.x<-7?'西':p.x>7?'东':'中'}${p.z<0?'北':'南'}${p.y<-.34?'地下':'地面'}`;
    const key=zone+surface.uuid+Number(mesh.castShadow)+Number(mesh.receiveShadow)+Number(mesh.geometry.hasAttribute('uv'));
    let batch=batches.get(key);
    if(!batch){batch={meshes:[],vertices:0,indices:0,material:surface,atlas,glow,baked};batches.set(key,batch);}
    const count=mesh.geometry.attributes.position.count;batch.meshes.push(mesh);batch.vertices+=count;batch.indices+=mesh.geometry.index?.count??count;
  }
  for(const batch of batches.values()){
    const {vertices,atlas,glow,baked}=batch;
    const pos=new Float32Array(3*vertices),normals=baked?new Int16Array(4*vertices):undefined,rgba=new Uint8Array(4*vertices);
    const lighting=baked&&grid?new Uint8Array(4*vertices):undefined,uv=atlas||(baked&&batch.meshes[0].geometry.hasAttribute('uv'))?new Float32Array(2*vertices):undefined;
    const indices=vertices>65535?new Uint32Array(batch.indices):new Uint16Array(batch.indices);
    let start=0,index=0;
    for(const mesh of batch.meshes){
      const {position,normal,color,uv:sourceUv}=mesh.geometry.attributes,material=mesh.material;
      const rect=atlas&&material.map?atlas.entries.get(material.map):undefined;
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      for(let i=0;i<position.count;i++){
        const j=start+i,at=j*4;p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
        pos[3*j]=p.x;pos[3*j+1]=p.y;pos[3*j+2]=p.z;
        if(color)sourceColor.setRGB(color.getX(i),color.getY(i),color.getZ(i));else sourceColor.setRGB(1,1,1);
        if(normals){
          n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);const ni=j*4;
          normals[ni]=Math.round(n.x*32767);normals[ni+1]=Math.round(n.y*32767);normals[ni+2]=Math.round(n.z*32767);
          if(lighting&&grid)bakeVertex(grid,p,n,sourceColor,lighting,at);
        }else sourceColor.multiply(material.color).multiplyScalar(glow?.25:.5);
        rgba[at]=Math.round(255*Math.min(1,sourceColor.r));rgba[at+1]=Math.round(255*Math.min(1,sourceColor.g));rgba[at+2]=Math.round(255*Math.min(1,sourceColor.b));rgba[at+3]=255;
        if(atlas&&rect&&uv){uv[2*j]=(rect.x+sourceUv.getX(i)*rect.width)/ATLAS_SIZE;uv[2*j+1]=1-(rect.y+(1-sourceUv.getY(i))*rect.height)/atlas.height;}
        else if(uv&&sourceUv){uv[2*j]=sourceUv.getX(i);uv[2*j+1]=sourceUv.getY(i);}
      }
      const ix=mesh.geometry.index;
      if(ix)for(let i=0;i<ix.count;i++)indices[index++]=start+ix.getX(i);else for(let i=0;i<position.count;i++)indices[index++]=start+i;
      start+=position.count;mesh.layers.set(MODEL_LAYER);
    }
    const geometry=new THREE.BufferGeometry();geometry.setIndex(new THREE.BufferAttribute(indices,1));
    geometry.setAttribute('position',new THREE.BufferAttribute(pos,3));geometry.setAttribute('color',new THREE.BufferAttribute(rgba,4,true));
    // 法线用四个有符号短整型对齐，GPU 只取前三个分量。
    if(normals)geometry.setAttribute('normal',new THREE.BufferAttribute(normals,4,true));
    if(lighting)geometry.setAttribute('lampFlux',new THREE.BufferAttribute(lighting,4,true));
    if(uv)geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geometry.computeBoundingSphere();const proxy=new THREE.Mesh(geometry,batch.material),first=batch.meshes[0];
    proxy.castShadow=first.castShadow;proxy.receiveShadow=first.receiveShadow;proxy.layers.enable(STATIC_SHADOW_LAYER);proxy.matrixAutoUpdate=false;runtime.add(proxy);
  }
  /** 昼夜和气象仅更改标量，不重新计算顶点或编译管线。 */
  function setNight(night:boolean,cover:number,practical:number):void{
    weight.value=(night?1+.08*cover:.43+.10*cover)*practical;
    windowLight.color.setScalar((night?4:3.36)*practical);
  }
  return {setNight,staticRoot:runtime,sourceDraws:meshes.length,batchDraws:batches.size};
}
