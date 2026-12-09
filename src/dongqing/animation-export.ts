import * as THREE from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

type Channel='position'|'quaternion'|'scale'|'morphTargetInfluences';
interface Log{initial:number[];previous:number[];times:number[];values:number[];lastFrame:number;}
/** 局部旋转以四元数保存，保证出租车连续转弯时不会突然翻转。 */
function read(node:THREE.Object3D,channel:Channel):number[]{
  if(channel==='morphTargetInfluences')return [...((node as THREE.Mesh).morphTargetInfluences??[])];
  return node[channel].toArray();
}
/** 采样真实模拟，将出租车、人偶、门和灯阵的形态键保存进同一个 GLB。 */
export async function exportAnimatedCity(world:THREE.Group,animate:(t:number)=>void,restoreTime:number,dynamicRoots?:THREE.Object3D[]):Promise<ArrayBuffer>{
  animate(0);const snapshot=world.clone(true),live:THREE.Object3D[]=[],copies:THREE.Object3D[]=[];
  world.traverse(o=>live.push(o));snapshot.traverse(o=>{
    copies.push(o);
    // Three.js 克隆光源时另建目标物，这里重新绑定实际子节点以供标准 glTF 读取。
    if(o instanceof THREE.DirectionalLight||o instanceof THREE.SpotLight){
      const target=o.children.find(child=>child.name==='灯具轴向');if(target)o.target=target;
    }
  });
  const moving=new Set<THREE.Object3D>();
  for(const root of dynamicRoots??[world])root.traverse(node=>moving.add(node));
  const records:{node:THREE.Object3D;copy:THREE.Object3D;channel:Channel;log:Log}[]=[];
  for(let i=0;i<live.length;i++){
    const node=live[i];if(!moving.has(node))continue;
    const channels:Channel[]=['position','quaternion','scale'];
    if((node as THREE.Mesh).morphTargetInfluences?.length)channels.push('morphTargetInfluences');
    for(const channel of channels){const initial=read(node,channel);records.push({node,copy:copies[i],channel,log:{initial,previous:[...initial],times:[],values:[],lastFrame:-2}});}
  }
  const tracks:THREE.KeyframeTrack[]=[],fps=24,duration=48;
  try{
    for(let frame=1;frame<=fps*duration;frame++){
      const time=frame/fps;animate(time);
      for(const {node,channel,log} of records){
        const value=read(node,channel);
        if(channel==='quaternion'&&value.reduce((sum,v,j)=>sum+v*log.previous[j],0)<0)for(let i=0;i<4;i++)value[i]*=-1;
        if(!value.some((v,j)=>Math.abs(v-log.previous[j])>1e-5))continue;
        if(!log.times.length&&frame>1){log.times.push(0);log.values.push(...log.initial);}
        if(log.lastFrame!==frame-1){log.times.push((frame-1)/fps);log.values.push(...log.previous);}
        log.times.push(time);log.values.push(...value);log.previous=value;log.lastFrame=frame;
      }
    }
    for(const {copy,channel,log} of records){if(!log.times.length)continue;
      if(log.times.at(-1)!==duration){log.times.push(duration);log.values.push(...log.previous);}
      const name=copy.uuid+'.'+channel,ctor=channel==='quaternion'?THREE.QuaternionKeyframeTrack:channel==='morphTargetInfluences'?THREE.NumberKeyframeTrack:THREE.VectorKeyframeTrack;
      tracks.push(new ctor(name,log.times,log.values));}
  }finally{animate(restoreTime);}
  const clip=new THREE.AnimationClip('上海 · 双岸圣诞夜',duration,tracks);
  return await new GLTFExporter().parseAsync(snapshot,{binary:true,onlyVisible:true,maxTextureSize:1024,animations:[clip]}) as ArrayBuffer;
}
