import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import {
  attribute,
  float,
  positionGeometry,
  uniform,
  vec3,
  wgslFn,
} from 'three/tsl';
import type { Weather } from './guide';
import { snowField } from './snow-field';

const DROPS = 1420,
  AIR_HEIGHT = 26;
// 同一根雨丝的头尾共用种子，线段连续地下落并轻微顺风倾斜。
const DROP_VERTEX = wgslFn(`
fn fallingDrop(origin:vec3f,tail:f32,t:f32)->vec3f{
  let cycles=11.+floor(fract(sin(origin.x*17.+origin.z*5.30)*3911.7)*4.);
  let y=.14+fract(origin.y/26.-t*cycles/48.)*26.;
  let x=origin.x+.078*y+.12*sin(6.2831853*t/48.+origin.z*.39);
  return vec3f(x+.028*tail,y+(.24+.11*fract(origin.x*.531))*tail,origin.z+.018*tail);
}`);

/** 原生 WebGPU 绘制飘雪、顺风雨丝与按深度衰减的江雾。 */
export function gpuWinterWeather(scene: THREE.Scene) {
  const time = uniform(0), snow = snowField(scene);
  const line = new Float32Array(DROPS * 6),
    tails = new Float32Array(DROPS * 2);
  let seed = 87371;
  /** 确保每次进入天气模式仍使用同一片空间的降水。 */
  function random(): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  /** 洒满两岸与塔冠附近的空域，楼板以下保持干燥。 */
  function origin(): [number, number, number] {
    return [(random() - 0.5) * 50, random() * AIR_HEIGHT, (random() - 0.5) * 36];
  }
  for (let i = 0; i < DROPS; i++) {
    const p = origin();
    line.set(p, i * 6);
    line.set(p, i * 6 + 3);
    tails[i * 2 + 1] = 1;
  }
  const drops = new THREE.BufferGeometry();
  drops.setAttribute('position', new THREE.BufferAttribute(line, 3));
  drops.setAttribute('dropTail', new THREE.BufferAttribute(tails, 1));
  const rainMat = new LineBasicNodeMaterial({
    color: 0xa8c4d2,
    transparent: true,
    opacity: 0.37,
    depthWrite: false,
    fog: false,
  });
  rainMat.name = '细雨 · WebGPU 斜向雨丝';
  rainMat.positionNode = vec3(
    DROP_VERTEX({ origin: positionGeometry, tail: float(attribute('dropTail', 'float')), t: time }),
  );
  const rain = new THREE.LineSegments(drops, rainMat);
  rain.name = '冬雨 · 风场';
  rain.frustumCulled = false;
  rain.renderOrder = 3;
  scene.add(rain);
  const fog = new THREE.Fog(0x8c8990, 35, 98);
  scene.fog = fog;
  /** 江雾与雨幕分别控制视距，避免在动画帧内重建管线。 */
  function set(mode: Weather, night: boolean): void {
    snow.set(mode === 'snow');
    rain.visible = mode === 'rain';
    if (mode === 'mist' || mode === 'rain') {
      const mist = mode === 'mist';
      fog.color.setHex(mist ? (night ? 0x435568 : 0x8c8990) : night ? 0x253a4b : 0x686b77);
      fog.near = mist ? 35 : 54;
      fog.far = mist ? 98 : 128;
    } else {
      fog.near = 10000;
      fog.far = 10100;
    }
  }
  set('clear', false);
  return { set, time, updateSnow: snow.update };
}
