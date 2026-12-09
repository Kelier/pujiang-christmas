import * as THREE from 'three';
import {positionWorld,reference,smoothstep,uniform} from 'three/tsl';

/** 街面、站厅与站台的楼板中心标高，与静态顶点的灯区相同。 */
export const STREET_SLAB=-.34;
export const CONCOURSE_SLAB=-3.33;
const HALF_SLAB=.08;

/** 按灯具的高度选择收光层。楼梯经过楼板时过渡，实体楼板另一面不再受该盏灯照明。 */
export function confineGpuPointLight(light:THREE.PointLight):void{
  const street=smoothstep(STREET_SLAB-HALF_SLAB,STREET_SLAB+HALF_SLAB,positionWorld.y);
  const upper=smoothstep(CONCOURSE_SLAB-HALF_SLAB,CONCOURSE_SLAB+HALF_SLAB,positionWorld.y);
  const level=light.position.y>=STREET_SLAB?street:light.position.y>=CONCOURSE_SLAB?upper.sub(street):upper.oneMinus();
  Object.assign(light,{colorNode:uniform(light.color).mul(reference('intensity','float',light)).mul(level)});
}

/** 两个视空间点用同一视图矩阵还原高度，因此镜像相机和行人 GPU 形变也采用正确楼层。 */
export function confineGlPointLights(scene:THREE.Scene):void{
  const materials=new Set<THREE.MeshStandardMaterial>();
  scene.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    for(const m of Array.isArray(object.material)?object.material:[object.material]){
      if(m instanceof THREE.MeshStandardMaterial)materials.add(m);
    }
  });
  const chunk=THREE.ShaderChunk.lights_fragment_begin
    .replace('PointLight pointLight;',`
      float receiverY=cameraPosition.y+dot(viewMatrix[1].xyz,geometryPosition);
      float street=smoothstep(${STREET_SLAB-HALF_SLAB},${STREET_SLAB+HALF_SLAB},receiverY);
      float upper=smoothstep(${CONCOURSE_SLAB-HALF_SLAB},${CONCOURSE_SLAB+HALF_SLAB},receiverY);
      PointLight pointLight;`)
    .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',`
      {
        vec3 offsetToLight=pointLight.position-geometryPosition;
        float sourceY=cameraPosition.y+dot(viewMatrix[1].xyz,pointLight.position);
        float floorGain=sourceY>=${STREET_SLAB}?street:(sourceY>=${CONCOURSE_SLAB}?upper-street:1.0-upper);
        if(floorGain>0.0 && (pointLight.distance<=0.0 || dot(offsetToLight,offsetToLight)<pointLight.distance*pointLight.distance)){
        getPointLightInfo( pointLight, geometryPosition, directLight );
        directLight.color*=floorGain;`)
    // 仅包围点光源循环的首次 BRDF 调用。区外光在原着色器中的贡献也为零。
    .replace(/RE_Direct\s*\([^;]+;/,match=>match+'\n} }');
  for(const m of materials){
    const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer);
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',chunk);
    };
    m.customProgramCacheKey=()=>key+'-local-floor-light';
  }
}
