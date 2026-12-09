import {DEFAULT_LIGHT_MIX,type SourceGains} from './light-mix';
import * as THREE from 'three';
import {createRoadLighting} from './road-illumination';
import type {WebGPURenderer} from 'three/webgpu';
import {glowTexture} from './atmosphere';
import {aim, CITY_LAMPS, cityEnvironmentMap} from './city-light-sources';
import {confineGpuPointLight} from './light-levels';
import {placeOnPlan} from './geography';
import {alignGpuColors, buildCityBatches, MODEL_LAYER, STATIC_SHADOW_LAYER} from './gpu-static-light';

/** 设置天光与可缓存的建筑投影。局部灯烘进分区网格，导出的灯仍能独立编辑。 */
export function gpuCityLighting(scene:THREE.Scene,world:THREE.Group,renderer:WebGPURenderer,architecture:THREE.Object3D,pavement:THREE.Object3D){
  // WebGPURenderer 根据原始半浮点经纬图生成自己的预过滤光照，后端间不共享 GPU 句柄。
  scene.environment=cityEnvironmentMap();
  const ambient=new THREE.HemisphereLight(0xadc4ed,0x796252,.45);
  const key=new THREE.DirectionalLight(0xa6c5fd,.68),rim=new THREE.DirectionalLight(0x97baf6,.46),front=new THREE.DirectionalLight(0xf1d9ba,.24);
  key.name='月色 · 主轮廓';rim.name='江岸蓝色轮廓';front.name='沿街微暖反射光';
  key.position.set(-26,29,8);rim.position.set(15,12,-23);front.position.set(-24,14,18);
  aim(key,0,0,0);aim(rim,0,0,0);aim(front,0,0,0);
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-33,right:33,top:29,bottom:-30,near:.15,far:103});key.shadow.camera.updateProjectionMatrix();
  // 单次缓存仅含静态建筑；移动的出租车和行人不会将影子留在旧位置。
  key.shadow.camera.layers.set(STATIC_SHADOW_LAYER);key.shadow.autoUpdate=false;key.shadow.bias=-.0003;key.shadow.normalBias=.031;
  scene.add(ambient);
  // Three 在每个场景共用灯光节点，首遍阴影与实景须收集到同一组灯，且顺序稳定。
  scene.children.splice(scene.children.indexOf(ambient),1);
  scene.children.unshift(ambient);
  world.add(key,rim,front);
  const batches=buildCityBatches(scene,[architecture,pavement],[ambient,key,rim,front]);
  alignGpuColors(world);
  // 每层的动态人物取邻近店面或顶灯的补光，静态烘焙网格使用独立灯列表。
  const fills=[
    {x:-5,y:2.38,z:9.05,tint:0xffc6a0,power:5.2,range:36,decay:.72},
    {x:7,y:-.89,z:8.68,tint:0xffcc9e,power:7.5,range:27,decay:1.05},
    {x:-10.8,y:-3.42,z:10.0,tint:0xb8daf4,power:9.3,range:24,decay:1.05},
    {x:10.2,y:-3.54,z:10.15,tint:0xc3e7ec,power:9.7,range:24,decay:1.05}
  ].map(({x,y,z,tint,power,range,decay})=>{
    const fill=new THREE.PointLight(tint,power,range,decay);fill.position.set(x,y,z);placeOnPlan(fill.position);
    confineGpuPointLight(fill);
    fill.name=y< -3?'站台顶灯散射':y<0?'站厅店面漫射':'临街橱窗反光';scene.add(fill);return {fill,power};
  });
  const practical=new THREE.Group();practical.name='夜景灯位 · 橱窗、屋檐与地铁灯箱';world.add(practical);
  const lamps=CITY_LAMPS.map(([x,y,z,tint,power,range])=>{
    const lamp=new THREE.PointLight(tint,power,range,2);lamp.position.set(x,y,z);placeOnPlan(lamp.position);
    lamp.name=(y<0?'车站':'街区')+'局部光 '+x;lamp.layers.set(MODEL_LAYER);practical.add(lamp);return lamp;
  });
  const accent=new THREE.SpotLight(0xffb37d,52,10,.65,.65,1.8);accent.name='武康路口 · 檐下投灯';
  accent.position.set(-19.85,2.51,7.94);placeOnPlan(accent.position);
  const target=new THREE.Vector3(-17.05,3.05,5.69);placeOnPlan(target);aim(accent,target.x,target.y,target.z);accent.layers.set(MODEL_LAYER);world.add(accent);
  const glowMaterial=new THREE.SpriteMaterial({map:glowTexture(),color:0xffca89,opacity:.34,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});
  const bulbs=new THREE.Group();bulbs.name='路灯光晕';scene.add(bulbs);
  for(const x of [-19,-12,-4,4.4,12.7,20.5]){
    const bulb=new THREE.Sprite(glowMaterial);bulb.position.set(x+.35,2.62,8.64);placeOnPlan(bulb.position);bulb.scale.setScalar(1.03);bulbs.add(bulb);
  }
  let previousNight:boolean|undefined;
  /** 调整真实天光、烘焙漫反射及展示模型中可编辑灯具的昼夜强度。 */
  function setNight(night:boolean,cover=0,gains:SourceGains=DEFAULT_LIGHT_MIX,softness=1):void {
    const cloud=THREE.MathUtils.clamp(cover,0,1);
    key.shadow.radius=.48+1.05*softness;
    ambient.intensity=(night?.42:1.04)+.13*cloud;
    key.color.set(night?0xa6c5fd:0xffcf98);key.intensity=(night?.68:1.73)*(1-.46*cloud);
    front.intensity=(night?.41:.50)+.07*cloud;rim.intensity=night?.48:.57;
    if(night!==previousNight){key.position.set(night?-26:-28,night?29:22,night?8:20);aim(key,0,0,0);key.shadow.needsUpdate=true;previousNight=night;}
    scene.environmentIntensity=night?.38:.54;renderer.toneMappingExposure=night?1.16:1.08;
    ambient.intensity*=gains.ambient;scene.environmentIntensity*=gains.ambient;
    key.intensity*=gains.directional;front.intensity*=gains.directional;rim.intensity*=gains.directional;
    for(let i=0;i<lamps.length;i++)lamps[i].intensity=CITY_LAMPS[i][4]*(night?1:.53)*gains.practical;
    for(const {fill,power} of fills)fill.intensity=power*(night?1:.66)*gains.practical;
    accent.intensity=(night?52:20)*gains.practical;glowMaterial.opacity=.34*gains.practical*softness;bulbs.visible=night&&gains.practical>0&&softness>0;
    batches.setNight(night,cloud,gains.practical);
  }
  // 阴影绘制仍用深度材质。同步灯的图层可避免首次阴影采集把主场景的灯列表清空。
  for(const light of [ambient,key,rim,front,...fills.map(({fill})=>fill)])light.layers.enable(STATIC_SHADOW_LAYER);
  setNight(true);
  return {setNight,ambient,staticRoot:batches.staticRoot,sourceDraws:batches.sourceDraws,batchDraws:batches.batchDraws};
}

/** 在车道上使用与灯具位置相符的近光与湿膜反射。 */
export function gpuRoadLighting(road:THREE.Mesh,cars:THREE.Group) {
  return createRoadLighting(road,cars,true);
}
