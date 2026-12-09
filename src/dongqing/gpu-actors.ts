import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {lightGpuPedestrian} from './pedestrian-light';
import {gpuActorMaterial} from './actor-fabrics';
import {Fn,attribute,int,ivec2,normalGeometry,normalLocal,positionGeometry,select,textureLoad,uniform,vec3,vertexIndex} from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';

const BANK_WIDTH=256;
const INSTANCE_STRIDE=24;

/** 每个层是一个静止姿态。位置及法线交替排列；可直接按顶点编号读取，无需存储缓冲。 */
function poseAtlas(geometry:THREE.BufferGeometry,count:number,includeNormals:boolean):THREE.DataArrayTexture{
  const positions=geometry.morphAttributes.position!,normals=geometry.morphAttributes.normal;
  const stride=includeNormals?2:1,vertices=geometry.getAttribute('position').count;
  const width=Math.min(BANK_WIDTH,vertices*stride),height=Math.ceil(vertices*stride/width),layer=width*height*4;
  const pixels=includeNormals?new Uint16Array(layer*count):new Float32Array(layer*count);
  for(let frame=0;frame<count;frame++){
    const p=positions[frame].array,n=normals?.[frame]?.array;
    for(let j=0;j<vertices;j++){
      const at=frame*layer+j*4*stride;
      for(let c=0;c<3;c++){
        const v=p[j*3+c];pixels[at+c]=includeNormals?THREE.DataUtils.toHalfFloat(v):v;
        if(includeNormals&&n)pixels[at+4+c]=THREE.DataUtils.toHalfFloat(n[j*3+c]);
      }
    }
  }
  const map=new THREE.DataArrayTexture(pixels,width,height,count);map.name=includeNormals?'人群姿态与法线':'灯阵轨迹';
  map.type=includeNormals?THREE.HalfFloatType:THREE.FloatType;map.minFilter=map.magFilter=THREE.NearestFilter;
  map.generateMipmaps=false;map.needsUpdate=true;return map;
}

/** 构造不携带导出形态键的实时几何，并共享静态的索引、基座顶点和顶点色。 */
function renderGeometry(source:THREE.BufferGeometry):THREE.BufferGeometry{
  const g=new THREE.BufferGeometry();g.setIndex(source.index);
  for(const key of ['position','normal','color','uv'])if(source.hasAttribute(key))g.setAttribute(key,source.getAttribute(key));
  // 原生 WebGPU 要求字节步长为 4 的倍数，RGB8 补全不透明 alpha 后才能作为顶点输入。
  const tint=source.getAttribute('color');
  if(tint?.itemSize===3&&tint.array instanceof Uint8Array){
    const rgb=tint.array,rgba=new Uint8Array(tint.count*4);
    for(let i=0;i<tint.count;i++){rgba[i*4]=rgb[i*3];rgba[i*4+1]=rgb[i*3+1];rgba[i*4+2]=rgb[i*3+2];rgba[i*4+3]=255;}
    g.setAttribute('color',new THREE.Uint8BufferAttribute(rgba,4,true));
  }
  g.boundingBox=source.boundingBox;g.boundingSphere=source.boundingSphere;return g;
}

/** 给同一顶点创建直接纹理读取，姿态编号在着色器中可以逐实例不同。 */
function atlasReader(atlas:THREE.DataArrayTexture,stride:number,offset:number){
  const pixel=int(vertexIndex).mul(stride).add(offset);
  const width=int(atlas.image.width),row=pixel.div(width),xy=ivec2(pixel.sub(row.mul(width)),row);
  return (frame:Node<'int'>)=>textureLoad(atlas,xy).depth(frame).xyz;
}

export interface CrowdBuffer{
  mesh:THREE.InstancedMesh;
  write:(instance:number,object:THREE.Mesh,first:number)=>void;
  flush:(visible:number)=>void;
}

/** 每人仅更新六个 vec4。四次直达姿态采样替代全姿态循环，接地及鞋尖转向与导出使用相同权重。 */
export function gpuCrowdBatch(source:THREE.BufferGeometry,blend:THREE.BufferAttribute,
  soles:THREE.Vector3[][],count:number,frames:number):CrowdBuffer{
  const geometry=renderGeometry(source);geometry.setAttribute('footBlend',blend);
  const atlas=poseAtlas(source,frames+3,true);
  const values=new Float32Array(count*INSTANCE_STRIDE);
  const stream=new THREE.InstancedInterleavedBuffer(values,INSTANCE_STRIDE).setUsage(THREE.StreamDrawUsage);
  const names=['poseMix','leftContact','rightContact','shoeYaw','actorAnchor','actorScale'];
  for(let j=0;j<names.length;j++)geometry.setAttribute(names[j],new THREE.InterleavedBufferAttribute(stream,4,j*4));
  const p=attribute<'vec4'>('poseMix','vec4'),left=attribute<'vec4'>('leftContact','vec4'),right=attribute<'vec4'>('rightContact','vec4');
  const spin=attribute<'vec4'>('shoeYaw','vec4'),foot=attribute<'vec2'>('footBlend','vec2');
  const anchor=attribute<'vec4'>('actorAnchor','vec4'),scale=attribute<'vec4'>('actorScale','vec4');
  const first=int(p.x),second=first.add(1).mod(frames),head=select(left.x.greaterThanEqual(0),int(frames+1),int(frames+2));
  const rightSide=foot.x.greaterThan(0);
  const turnSin=select(rightSide,spin.y,right.w),turnCos=select(rightSide,spin.z,spin.x);
  const center=select(rightSide,uniform(soles[1][0]),uniform(soles[0][0]));
  const position=atlasReader(atlas,2,0),normal=atlasReader(atlas,2,1);
  /** 根据模型当前朝向旋转局部变形。 */
  const rotate=(v:Node<'vec3'>)=>vec3(scale.w.mul(v.x).add(anchor.w.mul(v.z)),v.y,scale.w.mul(v.z).sub(anchor.w.mul(v.x)));
  /** 步态两帧、动作与单侧转头，每个顶点至多读取四个形态。 */
  const pose=(channel:typeof position)=>channel(first).mul(p.y).add(channel(second).mul(p.z))
    .add(channel(int(frames)).mul(p.w)).add(channel(head).mul(left.x.abs()));
  const material=gpuActorMaterial();
  lightGpuPedestrian(material);
  material.name='人群实时 · 步态与支撑足';
  material.positionNode=Fn(()=>{
    const toe=positionGeometry.sub(center),isFoot=foot.y;
    const delta=select(rightSide,right.xyz,left.yzw).mul(foot.x.abs());
    const yawOffset=vec3(toe.z.mul(turnSin).add(toe.x.mul(turnCos)),0,toe.z.mul(turnCos).sub(toe.x.mul(turnSin))).mul(isFoot);
    const n=normalGeometry;
    const yawNormal=vec3(n.z.mul(turnSin).add(n.x.mul(turnCos)),0,n.z.mul(turnCos).sub(n.x.mul(turnSin))).mul(isFoot);
    normalLocal.assign(rotate(n.add(pose(normal)).add(yawNormal).div(scale.xyz)));
    return rotate(positionGeometry.add(pose(position)).add(delta).add(yawOffset).mul(scale.xyz)).add(anchor.xyz);
  })();
  const mesh=new THREE.InstancedMesh(geometry,material,count);
  /** 传入现有姿态求解器给出的权重，省去重复计算和实例矩阵的拷贝。 */
  function write(instance:number,object:THREE.Mesh,firstIndex:number):void{
    const i=instance*INSTANCE_STRIDE,w=object.morphTargetInfluences!,f=frames;
    values[i]=firstIndex;values[i+1]=w[firstIndex];values[i+2]=w[(firstIndex+1)%f];values[i+3]=w[f];
    values[i+4]=w[f+1]-w[f+2];
    for(let j=0;j<6;j++)values[i+5+j]=w[f+3+j];
    values[i+11]=w[f+9];values[i+12]=w[f+10];values[i+13]=w[f+11];values[i+14]=w[f+12];
    values[i+16]=object.position.x;values[i+17]=object.position.y;values[i+18]=object.position.z;values[i+19]=Math.sin(object.rotation.y);
    values[i+20]=object.scale.x;values[i+21]=object.scale.y;values[i+22]=object.scale.z;values[i+23]=Math.cos(object.rotation.y);
  }
  /** 只提交视锥内的连续实例；相机转过街角时重新写入新出现的人。 */
  function flush(visible:number):void {
    mesh.count=visible;mesh.visible=visible>0;
    if(!visible)return;
    stream.clearUpdateRanges();stream.addUpdateRange(0,visible*INSTANCE_STRIDE);
    stream.needsUpdate=true;
  }
  return {mesh,write,flush};
}

/** 灯阵和烟花均只需四个相邻形态，由共享的位置图和两个四维常量完成实时插值。 */
export function gpuSkyMotion(source:THREE.BufferGeometry,original:THREE.MeshBasicMaterial){
  const atlas=poseAtlas(source,source.morphAttributes.position!.length,false),read=atlasReader(atlas,1,0);
  const stages=uniform(new THREE.Vector4()),mix=uniform(new THREE.Vector4());
  const material=new MeshBasicNodeMaterial({vertexColors:true,side:original.side,toneMapped:original.toneMapped,color:original.color});
  material.name='烟火 · 四帧轨迹';material.positionNode=positionGeometry
    .add(read(int(stages.x)).mul(mix.x)).add(read(int(stages.y)).mul(mix.y))
    .add(read(int(stages.z)).mul(mix.z)).add(read(int(stages.w)).mul(mix.w));
  return {geometry:renderGeometry(source),material,stages:stages.value,mix:mix.value};
}
