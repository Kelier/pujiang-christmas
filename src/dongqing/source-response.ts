import * as THREE from 'three';
import type {SourceGains} from './light-mix';

/** 将实体灯芯、实景环境探针和有灯箱背光的材质接回各自控制量。 */
export function sourceResponse(scene:THREE.Scene):(gains:SourceGains)=>void{
  const emitters=new Map<THREE.Material & {emissiveIntensity:number},number>();
  const probes=new Map<THREE.Material & {envMapIntensity:number},number>();
  const lamps=new Map<THREE.MeshBasicMaterial,THREE.Color>();
  const printed=new Map<THREE.MeshBasicMaterial,THREE.Color>();
  scene.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      // GPU 节点材质与 WebGL 物理材质共同公开这些光学属性，无须编译第二套材质。
      if('emissive' in m && m.emissive instanceof THREE.Color && (m.emissive.r+m.emissive.g+m.emissive.b)>0 && typeof m.emissiveIntensity==='number')emitters.set(m,m.emissiveIntensity);
      if(m.envMap&&typeof m.envMapIntensity==='number'&&!m.userData.quayStone)probes.set(m,m.envMapIntensity);
      if(!(m instanceof THREE.MeshBasicMaterial))continue;
      if(m.name.startsWith('局部灯芯 '))lamps.set(m,m.color.clone());
      else if(!m.transparent&&m.map&&(m.alphaTest===.15||m.name.includes('灯箱')))printed.set(m,m.color.clone());
    }
  });
  /** 实体灯芯关掉时回到未点亮的罩体，印刷标牌保留纸张的环境反射。 */
  return ({ambient,directional,practical})=>{
    for(const [m,base] of emitters)m.emissiveIntensity=base*practical;
    for(const [m,base] of probes)m.envMapIntensity=base*ambient;
    for(const [m,base] of lamps)m.color.copy(base).multiplyScalar(practical);
    const ink=.20*ambient+.14*directional+.66*practical;
    for(const [m,base] of printed)m.color.copy(base).multiplyScalar(ink);
  };
}
