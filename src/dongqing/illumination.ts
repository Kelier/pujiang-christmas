import {buildCityBatches} from './gpu-static-light';
import {DEFAULT_LIGHT_MIX,type SourceGains} from './light-mix';
import * as THREE from 'three';
import {createRoadLighting} from './road-illumination';
import {placeOnPlan} from './geography';
import {glowTexture} from './atmosphere';

import {aim, CITY_LAMPS, cityEnvironmentMap} from './city-light-sources';
/** 使用 WebGL 后端预过滤高光环境。 */
function cityEnvironment(renderer:THREE.WebGLRenderer):THREE.Texture{
  const map=cityEnvironmentMap();
  const pmrem=new THREE.PMREMGenerator(renderer);const result=pmrem.fromEquirectangular(map);
  map.dispose();pmrem.dispose();return result.texture;
}

/** 基于灯体的位置安排金色店面、深蓝天光与上下层不同色温的灯区。 */
export function cityLighting(scene:THREE.Scene,world:THREE.Group,renderer:THREE.WebGLRenderer,roots:THREE.Object3D[]){
  const batches=buildCityBatches(scene,roots);
  scene.environment=cityEnvironment(renderer);
  const ambient=new THREE.HemisphereLight(0x90aad9,0x6d5145,.33);
  const key=new THREE.DirectionalLight(0xb9cdee,.72);
  key.position.set(-26,29,8);
  key.castShadow=true;Object.assign(key.shadow.camera,{left:-31,right:31,top:28,bottom:-29,near:.1,far:102});
  key.shadow.camera.updateProjectionMatrix();key.shadow.mapSize.set(2048,2048);key.shadow.normalBias=.025;key.shadow.bias=-.00020;
  const rim=new THREE.DirectionalLight(0x97baf6,.43);rim.position.set(15,12,-23);
  const front=new THREE.DirectionalLight(0xf1d9ba,.22);front.position.set(-24,14,18);
  key.name='月色 · 主轮廓';front.name='沿街微暖反射光';rim.name='江岸蓝色轮廓';
  scene.add(ambient);world.add(key,rim,front);aim(key,0,0,0);aim(rim,0,0,0);aim(front,0,0,0);
  const practical=new THREE.Group();practical.name='夜景灯位 · 橱窗、屋檐与地铁灯箱';world.add(practical);
  const lamps=CITY_LAMPS.map(([x,y,z,tint,power,range])=>{
    const lamp=new THREE.PointLight(tint,power,range,2);
    lamp.position.set(x,y,z);placeOnPlan(lamp.position);lamp.name=(y<0?'车站':'街区')+'局部光 '+x;practical.add(lamp);return lamp;
  });
  // 让老洋房骑楼投下有方向的暗部，暖色灯源置于窗前偏侧，避免正面照平。
  const accent=new THREE.SpotLight(0xffb37d,52,10,.65,.65,1.8);
  accent.name='武康路口 · 檐下投灯';accent.position.set(-19.85,2.51,7.94);
  placeOnPlan(accent.position);
  const aimPoint=new THREE.Vector3(-17.05,3.05,5.69);placeOnPlan(aimPoint);
  aim(accent,aimPoint.x,aimPoint.y,aimPoint.z);
  accent.castShadow=true;accent.shadow.mapSize.set(768,768);accent.shadow.bias=-.0005;accent.shadow.normalBias=.016;
  world.add(accent);
  const glow=glowTexture();
  const bulbs=new THREE.Group();bulbs.name='镜头中的路灯光晕';scene.add(bulbs);
  for(const [x,z] of [[-19,8.56],[-12,8.56],[-4,8.56],[4.4,8.56],[12.7,8.56],[20.5,8.56]]){
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:glow,color:0xffca89,opacity:.36,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
    sprite.position.set(x+.35,2.62,z+.08);placeOnPlan(sprite.position);sprite.scale.setScalar(1.03);bulbs.add(sprite);
  }
  let shadowNight:boolean|undefined;
  /** 分别调整暗部、天空轮廓和实际光源的曝光，保留阴影所在的位置。 */
  function setNight(night:boolean,cover=0,gains:SourceGains=DEFAULT_LIGHT_MIX,softness=1):void{
    batches.setNight(night,cover,gains.practical);
    ambient.intensity=night?.39:1.04;
    key.intensity=night?.68:1.73;key.color.set(night?0xa6c5fd:0xffcf98);
    if(shadowNight!==night){
      key.position.set(night?-26:-28,night?29:22,night?8:20);aim(key,0,0,0);
      renderer.shadowMap.needsUpdate=true;shadowNight=night;
    }
    // 调光只改变已有阴影附件的取样半径，拖动时不重复绘制整城深度。
    key.shadow.radius=.75+1.75*softness;accent.shadow.radius=.5+1.0*softness;
    front.intensity=night?.41:.50;rim.intensity=night?.48:.57;
    scene.environmentIntensity=night?.38:.54;renderer.toneMappingExposure=night?1.16:1.08;
    key.intensity*=1-.46*cover;front.intensity+=.07*cover;ambient.intensity+=.13*cover;
    ambient.intensity*=gains.ambient;scene.environmentIntensity*=gains.ambient;
    key.intensity*=gains.directional;front.intensity*=gains.directional;rim.intensity*=gains.directional;
    lamps.forEach((light,i)=>light.intensity=CITY_LAMPS[i][4]*(night?1:.53)*gains.practical);
    accent.intensity=(night?52:20)*gains.practical;bulbs.visible=night&&gains.practical>0&&softness>0;
    for(const bulb of bulbs.children)(bulb as THREE.Sprite).material.opacity=.36*gains.practical*softness;
  }
  return {setNight,ambient,staticRoot:batches.staticRoot};
}

/** 在车道上使用与灯具位置相符的近光与湿膜反射。 */
export function roadLighting(road:THREE.Mesh,cars:THREE.Group) {
  return createRoadLighting(road,cars,false);
}
