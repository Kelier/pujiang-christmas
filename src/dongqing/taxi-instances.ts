import * as THREE from 'three';
import {instanceIndex,int,ivec2,textureLoad,varying,uniform,vertexIndex} from 'three/tsl';
import {copyArchitecturalNode,MODEL_LAYER} from './gpu-static-light';

type Part=THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
interface Member { car:THREE.Object3D; part:Part; relative:THREE.Matrix4; }
/** 检查同一车款各批顶点布局，避免将换了几何的车型放进同一个实例组。 */
function sameAttribute(a:THREE.BufferAttribute|undefined,b:THREE.BufferAttribute|undefined):boolean{
  if(!a||!b)return a===b;
  if(a.itemSize!==b.itemSize||a.count!==b.count||a.normalized!==b.normalized)return false;
  for(let i=0;i<a.array.length;i++)if(a.array[i]!==b.array[i])return false;
  return true;
}
/** 同一套轮辋和车壳仅提交一次。车漆、座椅和司机服饰各自取本车顶点色。 */
export function taxiInstances(scene:THREE.Scene,cars:THREE.Group){
  const bank=new Map<string,Member[]>();
  cars.updateWorldMatrix(true,true);
  for(const car of cars.children){
    const inverse=car.matrixWorld.clone().invert();let slot=0;
    car.traverse(part=>{
      if(!(part instanceof THREE.Mesh)||!(part.material instanceof THREE.MeshStandardMaterial)||part.material.transparent)return;
      const key=[slot++,part.material.uuid,part.castShadow,part.receiveShadow].join('/');
      const member={car,part:part as Part,relative:new THREE.Matrix4().multiplyMatrices(inverse,part.matrixWorld)};
      const group=bank.get(key);if(group)group.push(member);else bank.set(key,[member]);
    });
  }
  const groups:{mesh:THREE.InstancedMesh;members:Member[]}[]=[],matrix=new THREE.Matrix4();
  for(const members of bank.values()){
    if(members.length<2)continue;
    const first=members[0].part,geometry=first.geometry,base=geometry.getAttribute('color') as THREE.BufferAttribute;
    if(!base||!members.every(({part})=>{
      const g=part.geometry,keys=Object.keys(geometry.attributes);
      return keys.length===Object.keys(g.attributes).length&&keys.every(name=>name==='color'
        ?g.getAttribute(name)?.count===base.count:sameAttribute(geometry.getAttribute(name) as THREE.BufferAttribute,g.getAttribute(name) as THREE.BufferAttribute))
        &&sameAttribute(geometry.index??undefined,g.index??undefined);
    }))continue;
    let material:THREE.Material=first.material;
    if(!members.every(({part})=>sameAttribute(base,part.geometry.getAttribute('color') as THREE.BufferAttribute))){
      const width=Math.min(256,base.count),rows=Math.ceil(base.count/width);
      const data=new Uint8Array(4*width*rows*members.length);
      members.forEach(({part},i)=>{
        const col=part.geometry.getAttribute('color');
        for(let v=0;v<col.count;v++){
          const offset=4*(i*width*rows+v);
          data[offset]=Math.round(255*col.getX(v));data[offset+1]=Math.round(255*col.getY(v));data[offset+2]=Math.round(255*col.getZ(v));data[offset+3]=255;
        }
      });
      const atlas=new THREE.DataTexture(data,width,rows*members.length);
      atlas.needsUpdate=true;atlas.generateMipmaps=false;
      const node=copyArchitecturalNode(first.material);node.vertexColors=false;
      const coords=ivec2(int(vertexIndex).mod(width),int(vertexIndex).div(width).add(int(instanceIndex).mul(rows)));
      node.colorNode=varying(textureLoad(atlas,coords).rgb).mul(uniform(node.color));
      material=node;
    }
    const mesh=new THREE.InstancedMesh(geometry,material,members.length);
    mesh.name='出租车实例 · '+first.material.name;mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
    mesh.instanceMatrix.setUsage(THREE.StreamDrawUsage);
    // 边界覆盖整条循环车道。车辆或镜头移动无需重算数十次球体。
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.7,13.4),25.5);
    for(const {part} of members)part.layers.set(MODEL_LAYER);
    scene.add(mesh);groups.push({mesh,members});
  }
  /** 共用各车的刚体变换，车道光照仍以原车中心采样。 */
  function update():void{
    cars.updateWorldMatrix(true,false);
    for(const car of cars.children)car.updateWorldMatrix(false,false);
    for(const {mesh,members} of groups){
      members.forEach(({car,relative},i)=>mesh.setMatrixAt(i,matrix.multiplyMatrices(car.matrixWorld,relative)));
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  return {update};
}
