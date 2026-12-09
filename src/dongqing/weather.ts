import * as THREE from 'three';
import type {Weather} from './guide';
import {snowField} from './snow-field';

/** 在两岸上空均匀播撒粒子。雨滴以带方向的短线下落，雪片各自缓慢漂移。 */
export function winterWeather(scene:THREE.Scene) {
  const dropCount=1850,extent=26,snow=snowField(scene);
  const uniforms={time:{value:0}};
  let seed=87371;
  /** 固定种子让三轴独立取样，近看雨丝不会排列为规则的斜行。 */
  function random():number {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  /** 覆盖实体展台和最高塔附近的空域。 */
  function seeds():number[]{return [(random()-.5)*50,random()*extent,(random()-.5)*36];}
  const dropPositions=new Float32Array(dropCount*6),ends=new Float32Array(dropCount*2);
  for(let i=0;i<dropCount;i++){const p=seeds();dropPositions.set(p,i*6);dropPositions.set(p,i*6+3);ends[i*2+1]=1;}
  const drops=new THREE.BufferGeometry();
  drops.setAttribute('position',new THREE.BufferAttribute(dropPositions,3));drops.setAttribute('tail',new THREE.BufferAttribute(ends,1));
  const rain=new THREE.LineSegments(drops,new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,vertexShader:`uniform float time;attribute float tail;void main(){vec3 p=position;p.y=.14+mod(p.y-time*(6.1+1.28*sin(p.x)),26.);p.x+=.105*p.y;p+=vec3(.026,.31,.018)*tail;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:'void main(){gl_FragColor=vec4(.59,.73,.83,.35);}'}));
  rain.frustumCulled=false;rain.renderOrder=3;scene.add(rain);
  /** 雾的深度以镜头到模型距离为基准，近景仍有清楚的节庆灯色。 */
  function set(mode:Weather,night:boolean):void {
    snow.set(mode==='snow');rain.visible=mode==='rain';
    scene.fog=mode==='mist'?new THREE.Fog(night?0x435568:0x8c8990,35,98):mode==='rain'?new THREE.Fog(night?0x253a4b:0x686b77,54,128):null;
  }
  return {set,time:uniforms.time,updateSnow:snow.update};
}
